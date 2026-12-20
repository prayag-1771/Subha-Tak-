// SubahTakPhone: reaching families who have no box, by phone. Its own stack, so it deploys and tears down on its own:
//   - an Amazon Connect instance (Connect-managed users, inbound and outbound calls) with two flows written as code
//     in phone-flows.ts: the bedtime call (four keypad questions, one optional, the forecast in Hindi by Polly's Kajal)
//     and the neighbour's call in the alert chain (press 1 going, 2 cannot)
//   - the Lambda those flows call (phone-connect), which plays the night with the same core code as the planner
//   - a nightly EventBridge Scheduler run at 21:30 IST (phone-dial) that checks each registered area's overnight low
//     and would place the bedtime calls; with no number attached it only logs who it would call
//   - a registrations table (sample areas and families with numbers that are obviously not real)
//   - a function URL (phone-web) for the site's call simulator: tonight's run, a dry check, and the call's voice
// No phone number is claimed here, and nothing dials until a number is attached and /subahtak/phone/calls reads "on".
// Nothing is exported to or imported from the main stack: the main API's URL comes in as context (-c apiUrl=…).
import * as cdk from 'aws-cdk-lib'
import { Construct } from 'constructs'
import { aws_connect as connect, aws_dynamodb as dynamodb, aws_iam as iam, aws_lambda as lambda, aws_logs as logs, aws_s3 as s3, aws_scheduler as scheduler, aws_ssm as ssm } from 'aws-cdk-lib'
import { LambdaInvoke } from 'aws-cdk-lib/aws-scheduler-targets'
import path from 'node:path'
import { bedtimeFlow, neighbourFlow } from './phone-flows'

export interface PhoneProps extends cdk.StackProps {
  /** The main stack's HTTP API, for the neighbour's "I am going" (POST /rooms/:id/ack). */
  apiUrl?: string
  /** false leaves Amazon Connect out (flows stay as code, the simulator and the nightly check still work). */
  connect: boolean
}

export class SubahTakPhoneStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: PhoneProps) {
    super(scope, id, props)
    const { account, region } = this
    const removal = cdk.RemovalPolicy.DESTROY

    const table = new dynamodb.Table(this, 'Registrations', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expires',
      removalPolicy: removal,
    })
    // the simulator's spoken lines, recorded once each by Polly and kept here
    const clips = new s3.Bucket(this, 'Clips', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: removal,
      autoDeleteObjects: true,
      lifecycleRules: [{ expiration: cdk.Duration.days(90) }],
    })

    const environment: Record<string, string> = { PHONE_TABLE: table.tableName, CLIPS_BUCKET: clips.bucketName, API_URL: props.apiUrl ?? '' }
    const fn = (name: string, opts: Partial<lambda.FunctionProps> = {}) =>
      new lambda.Function(this, name, {
        functionName: `subahtak-${name}`,
        runtime: lambda.Runtime.NODEJS_22_X,
        architecture: lambda.Architecture.ARM_64,
        handler: 'index.handler',
        code: lambda.Code.fromAsset(path.join(__dirname, '..', 'dist', name)),
        memorySize: 256,
        timeout: cdk.Duration.seconds(30),
        environment,
        logGroup: new logs.LogGroup(this, `${name}Logs`, { logGroupName: `/subahtak/${name}`, retention: logs.RetentionDays.ONE_WEEK, removalPolicy: removal }),
        ...opts,
      })
    // Connect waits at most 8 seconds for the flow's Lambda
    const answer = fn('phone-connect', { timeout: cdk.Duration.seconds(8) })
    const dial = fn('phone-dial', { timeout: cdk.Duration.seconds(60) })
    const web = fn('phone-web', { timeout: cdk.Duration.seconds(20) })

    for (const f of [answer, dial, web]) table.grantReadWriteData(f)
    clips.grantReadWrite(web)
    web.addToRolePolicy(new iam.PolicyStatement({ actions: ['polly:SynthesizeSpeech'], resources: ['*'] }))
    const ssmRead = new iam.PolicyStatement({ actions: ['ssm:GetParameter'], resources: [`arn:aws:ssm:${region}:${account}:parameter/subahtak/phone/*`] })
    for (const f of [dial, web]) f.addToRolePolicy(ssmRead)
    // the neighbour's answer releases (or moves on) the alert chain's waiting step
    answer.addToRolePolicy(new iam.PolicyStatement({ actions: ['states:SendTaskSuccess'], resources: ['*'] }))
    // a described room's air rate from the main stack's air model, when it is deployed
    answer.addToRolePolicy(new iam.PolicyStatement({ actions: ['sagemaker:InvokeEndpoint'], resources: [`arn:aws:sagemaker:${region}:${account}:endpoint/subahtak-air`] }))

    // ── Amazon Connect ──
    let instanceId = ''
    if (props.connect) {
      const instance = new connect.CfnInstance(this, 'Connect', {
        identityManagementType: 'CONNECT_MANAGED',
        instanceAlias: `subahtak-${account}`,
        attributes: { inboundCalls: true, outboundCalls: true, contactflowLogs: true },
      })
      instanceId = instance.attrId
      answer.addPermission('ConnectInvoke', { principal: new iam.ServicePrincipal('connect.amazonaws.com'), sourceAccount: account, sourceArn: instance.attrArn })
      const association = new connect.CfnIntegrationAssociation(this, 'ConnectLambda', { instanceId: instance.attrArn, integrationType: 'LAMBDA_FUNCTION', integrationArn: answer.functionArn })
      const flow = (fid: string, name: string, description: string, content: string) => {
        const f = new connect.CfnContactFlow(this, fid, { instanceArn: instance.attrArn, name, description, type: 'CONTACT_FLOW', state: 'ACTIVE', content })
        f.node.addDependency(association)
        return f
      }
      const bedtime = flow('BedtimeFlow', 'Subah Tak bedtime call', 'Four keypad questions and tonight’s forecast in Hindi', bedtimeFlow(answer.functionArn))
      const neighbour = flow('NeighbourFlow', 'Subah Tak neighbour call', 'Asks the neighbour to knock: 1 going, 2 cannot', neighbourFlow(answer.functionArn))
      // the flow ARN ends …/contact-flow/<id>
      const flowId = (f: connect.CfnContactFlow) => cdk.Fn.select(3, cdk.Fn.split('/', f.attrContactFlowArn))
      dial.addEnvironment('CONNECT_INSTANCE_ID', instance.attrId)
      dial.addEnvironment('BEDTIME_FLOW_ID', flowId(bedtime))
      dial.addEnvironment('NEIGHBOUR_FLOW_ID', flowId(neighbour))
      dial.addToRolePolicy(new iam.PolicyStatement({ actions: ['connect:StartOutboundVoiceContact'], resources: [instance.attrArn, `${instance.attrArn}/contact/*`] }))
      new cdk.CfnOutput(this, 'ConnectInstanceId', { value: instance.attrId })
      new cdk.CfnOutput(this, 'ConnectAccessUrl', { value: `https://subahtak-${account}.my.connect.aws` })
      new cdk.CfnOutput(this, 'BedtimeFlowId', { value: flowId(bedtime) })
      new cdk.CfnOutput(this, 'NeighbourFlowId', { value: flowId(neighbour) })
    }

    // ── tonight's check: 21:30 India time, every night ──
    new scheduler.Schedule(this, 'Nightly', {
      scheduleName: 'subahtak-phone-nightly',
      description: 'Checks each registered area’s overnight low and places (or, with no number, logs) the bedtime calls',
      schedule: scheduler.ScheduleExpression.cron({ minute: '30', hour: '21', timeZone: cdk.TimeZone.ASIA_KOLKATA }),
      target: new LambdaInvoke(dial, { input: scheduler.ScheduleTargetInput.fromObject({ kind: 'nightly' }), retryAttempts: 1 }),
    })

    // ── the site's call simulator ──
    const url = web.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      cors: { allowedOrigins: ['*'], allowedMethods: [lambda.HttpMethod.GET, lambda.HttpMethod.POST], allowedHeaders: ['content-type'], maxAge: cdk.Duration.hours(1) },
    })

    // where the main stack's alert chain finds the neighbour call, read at run time (missing: the step stays Telegram
    // only). The function only logs who it would phone until a number is attached and calls are switched on.
    new ssm.StringParameter(this, 'NeighbourFn', {
      parameterName: '/subahtak/phone/neighbour-fn',
      stringValue: dial.functionArn,
      description: 'The Lambda the alert chain invokes to phone the neighbour',
    })
    new ssm.StringParameter(this, 'ConnectParam', {
      parameterName: '/subahtak/phone/connect',
      stringValue: instanceId || 'none',
      description: 'The Amazon Connect instance the phone calls use ("none": not set up)',
    })

    new cdk.CfnOutput(this, 'PhoneUrl', { value: url.url })
    new cdk.CfnOutput(this, 'PhoneTable', { value: table.tableName })
    new cdk.CfnOutput(this, 'ClipsBucket', { value: clips.bucketName })
    new cdk.CfnOutput(this, 'DialFunction', { value: dial.functionName })
  }
}
