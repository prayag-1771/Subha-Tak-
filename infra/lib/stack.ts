import * as cdk from 'aws-cdk-lib'
import { Construct } from 'constructs'
import {
  aws_amplify as amplify,
  aws_budgets as budgets,
  aws_cloudwatch as cw,
  aws_cloudwatch_actions as cwActions,
  aws_dynamodb as dynamodb,
  aws_events as events,
  aws_events_targets as targets,
  aws_iam as iam,
  aws_iot as iot,
  aws_lambda as lambda,
  aws_logs as logs,
  aws_s3 as s3,
  aws_sns as sns,
  aws_sns_subscriptions as subs,
  aws_ssm as ssm,
  aws_stepfunctions as sfn,
  aws_stepfunctions_tasks as tasks,
  custom_resources as cr,
} from 'aws-cdk-lib'
import { CfnStage, CorsHttpMethod, HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2'
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations'
import path from 'node:path'

export interface SubahTakProps extends cdk.StackProps {
  alertEmail?: string
  bedrockModel: string
  monthlyBudgetUsd: number
}

/**
 * Subah Tak on AWS, in one stack:
 *   room box / simulated room → IoT Core rule → ingest Lambda (forecast) → DynamoDB
 *   ingest → EventBridge → Step Functions (bedtime warning, night alert chain) → notify Lambda
 *   notify → Polly (Hindi voice) · Bedrock (friendly wording) · Telegram · IoT command topic (fan)
 *   web pages (Amplify) → HTTP API → api Lambda
 */
export class SubahTakStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: SubahTakProps) {
    super(scope, id, props)
    const { account, region } = this
    const removal = cdk.RemovalPolicy.DESTROY

    // ── data ──
    const table = (tid: string, sortKey?: dynamodb.Attribute, ttl?: string) =>
      new dynamodb.Table(this, tid, {
        partitionKey: { name: 'roomId', type: dynamodb.AttributeType.STRING },
        sortKey,
        billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
        timeToLiveAttribute: ttl,
        removalPolicy: removal,
      })
    const rooms = table('Rooms')
    const readings = table('Readings', { name: 't', type: dynamodb.AttributeType.NUMBER }, 'expires')
    const incidents = table('Incidents', { name: 'incidentId', type: dynamodb.AttributeType.STRING })
    const validation = table('Validation', { name: 'runId', type: dynamodb.AttributeType.STRING })

    const audio = new s3.Bucket(this, 'Audio', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      lifecycleRules: [{ prefix: 'audio/', expiration: cdk.Duration.days(7) }],
      removalPolicy: removal,
      autoDeleteObjects: true,
    })

    // ── the air model: SageMaker learns a room's air-change rate from how it is built (scripts/train-air.mjs) ──
    const ml = new s3.Bucket(this, 'MlData', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      lifecycleRules: [{ prefix: 'air/output/', expiration: cdk.Duration.days(30) }],
      removalPolicy: removal,
      autoDeleteObjects: true,
    })
    const sagemakerRole = new iam.Role(this, 'SageMakerRole', {
      roleName: `subahtak-sagemaker-${region}`,
      assumedBy: new iam.ServicePrincipal('sagemaker.amazonaws.com'),
      description: 'Training jobs and the serverless endpoint of the Subah Tak air model',
    })
    ml.grantReadWrite(sagemakerRole)
    sagemakerRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents', 'logs:DescribeLogStreams'],
        resources: [`arn:aws:logs:${region}:${account}:log-group:/aws/sagemaker/*`],
      }),
    )
    sagemakerRole.addToPolicy(new iam.PolicyStatement({ actions: ['cloudwatch:PutMetricData'], resources: ['*'], conditions: { StringEquals: { 'cloudwatch:namespace': ['/aws/sagemaker/TrainingJobs', '/aws/sagemaker/Endpoints'] } } }))
    sagemakerRole.addToPolicy(new iam.PolicyStatement({ actions: ['ecr:GetAuthorizationToken', 'ecr:BatchGetImage', 'ecr:GetDownloadUrlForLayer', 'ecr:BatchCheckLayerAvailability'], resources: ['*'] }))
    const airEndpoint = 'subahtak-air'

    const bus = new events.EventBus(this, 'Bus', { eventBusName: 'subahtak' })

    const endpoint = new cr.AwsCustomResource(this, 'IotEndpointLookup', {
      onCreate: {
        service: 'Iot',
        action: 'describeEndpoint',
        parameters: { endpointType: 'iot:Data-ATS' },
        physicalResourceId: cr.PhysicalResourceId.of('subahtak-iot-endpoint'),
      },
      policy: cr.AwsCustomResourcePolicy.fromSdkCalls({ resources: cr.AwsCustomResourcePolicy.ANY_RESOURCE }),
      installLatestAwsSdk: false,
    })
    const iotEndpoint = endpoint.getResponseField('endpointAddress')

    new ssm.StringParameter(this, 'BedrockModel', {
      parameterName: '/subahtak/bedrock/model',
      stringValue: props.bedrockModel,
      description: 'Bedrock model or inference profile that rewords the bedtime warning (templates are the fallback)',
    })

    // ── functions ──
    const environment = {
      ROOMS_TABLE: rooms.tableName,
      READINGS_TABLE: readings.tableName,
      INCIDENTS_TABLE: incidents.tableName,
      VALIDATION_TABLE: validation.tableName,
      AUDIO_BUCKET: audio.bucketName,
      EVENT_BUS: bus.eventBusName,
      IOT_ENDPOINT: iotEndpoint,
      AIR_ENDPOINT: airEndpoint,
    }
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
    const ingest = fn('ingest', { timeout: cdk.Duration.seconds(20) })
    const api = fn('api', { timeout: cdk.Duration.seconds(28) }) // the air model's serverless endpoint can take a cold start
    const notify = fn('notify', { timeout: cdk.Duration.seconds(40), memorySize: 512 })
    const telegram = fn('telegram', { timeout: cdk.Duration.seconds(20) })
    const simulator = fn('simulator', { timeout: cdk.Duration.seconds(75), memorySize: 256 })

    rooms.grantReadWriteData(ingest)
    readings.grantReadWriteData(ingest)
    incidents.grantReadWriteData(ingest)
    validation.grantReadWriteData(ingest)
    bus.grantPutEventsTo(ingest)
    // the box's own oxygen line goes down on the command topic
    ingest.addToRolePolicy(new iam.PolicyStatement({ actions: ['iot:Publish'], resources: [`arn:aws:iot:${region}:${account}:topic/subahtak/*/command`] }))

    rooms.grantReadWriteData(api)
    readings.grantReadWriteData(api) // a room reset clears its readings
    incidents.grantReadWriteData(api)
    validation.grantReadData(api)
    // a room's description goes to the air model's serverless endpoint
    api.addToRolePolicy(new iam.PolicyStatement({ actions: ['sagemaker:InvokeEndpoint'], resources: [`arn:aws:sagemaker:${region}:${account}:endpoint/${airEndpoint}`] }))

    rooms.grantReadWriteData(notify)
    incidents.grantReadWriteData(notify)
    audio.grantReadWrite(notify)

    rooms.grantReadWriteData(telegram)
    incidents.grantReadWriteData(telegram)

    rooms.grantReadWriteData(simulator)
    readings.grantReadData(simulator)

    const ssmRead = new iam.PolicyStatement({
      actions: ['ssm:GetParameter'],
      resources: [`arn:aws:ssm:${region}:${account}:parameter/subahtak/*`],
    })
    const kmsViaSsm = new iam.PolicyStatement({
      actions: ['kms:Decrypt'],
      resources: ['*'],
      conditions: { StringEquals: { 'kms:ViaService': `ssm.${region}.amazonaws.com` } },
    })
    const sendTask = new iam.PolicyStatement({ actions: ['states:SendTaskSuccess'], resources: ['*'] })
    for (const f of [api, notify, telegram]) {
      f.addToRolePolicy(ssmRead)
      f.addToRolePolicy(kmsViaSsm)
      f.addToRolePolicy(sendTask)
    }
    notify.addToRolePolicy(new iam.PolicyStatement({ actions: ['polly:SynthesizeSpeech'], resources: ['*'] }))
    notify.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel'],
        resources: ['arn:aws:bedrock:*::foundation-model/*', `arn:aws:bedrock:*:${account}:inference-profile/*`],
      }),
    )
    notify.addToRolePolicy(new iam.PolicyStatement({ actions: ['iot:Publish'], resources: [`arn:aws:iot:${region}:${account}:topic/subahtak/*/command`] }))
    // the neighbour step also phones, through the phone stack's dialler when it is deployed (SubahTakPhone)
    notify.addToRolePolicy(new iam.PolicyStatement({ actions: ['lambda:InvokeFunction'], resources: [`arn:aws:lambda:${region}:${account}:function:subahtak-phone-*`] }))
    simulator.addToRolePolicy(new iam.PolicyStatement({ actions: ['iot:Publish'], resources: [`arn:aws:iot:${region}:${account}:topic/subahtak/demo/telemetry`] }))
    // a box on Wi-Fi catches up from its thing's shadow (the SubahTakBox stack); the API shows it on the box page
    const boxThings = `arn:aws:iot:${region}:${account}:thing/subahtak-*`
    for (const f of [ingest, notify, api]) f.addToRolePolicy(new iam.PolicyStatement({ actions: ['iot:UpdateThingShadow'], resources: [boxThings] }))
    api.addToRolePolicy(new iam.PolicyStatement({ actions: ['iot:GetThingShadow'], resources: [boxThings] }))

    // ── IoT Core: one rule carries every room's readings to the forecast ──
    const rule = new iot.CfnTopicRule(this, 'TelemetryRule', {
      ruleName: 'subahtak_telemetry',
      topicRulePayload: {
        sql: "SELECT *, topic(2) AS roomId FROM 'subahtak/+/telemetry'",
        awsIotSqlVersion: '2016-03-23',
        ruleDisabled: false,
        actions: [{ lambda: { functionArn: ingest.functionArn } }],
      },
    })
    ingest.addPermission('IotInvoke', { principal: new iam.ServicePrincipal('iot.amazonaws.com'), sourceArn: rule.attrArn })

    new iot.CfnPolicy(this, 'DevicePolicy', {
      policyName: 'subahtak-device',
      policyDocument: {
        Version: '2012-10-17',
        Statement: [
          { Effect: 'Allow', Action: 'iot:Connect', Resource: `arn:aws:iot:${region}:${account}:client/subahtak-*` },
          { Effect: 'Allow', Action: 'iot:Publish', Resource: `arn:aws:iot:${region}:${account}:topic/subahtak/*/telemetry` },
          { Effect: 'Allow', Action: 'iot:Subscribe', Resource: `arn:aws:iot:${region}:${account}:topicfilter/subahtak/*/command` },
          { Effect: 'Allow', Action: 'iot:Receive', Resource: `arn:aws:iot:${region}:${account}:topic/subahtak/*/command` },
        ],
      },
    })

    // the simulated room plays the next stretch of its night once a minute
    new events.Rule(this, 'SimulatorTick', {
      schedule: events.Schedule.rate(cdk.Duration.minutes(1)),
      targets: [new targets.LambdaFunction(simulator, { retryAttempts: 0 })],
    })

    // ── Step Functions: what to say at bedtime ──
    const room = { 'roomId.$': '$.detail.roomId' }
    const say = (sid: string, step: string, extra: Record<string, string> = {}) =>
      new tasks.LambdaInvoke(this, sid, {
        lambdaFunction: notify,
        payload: sfn.TaskInput.fromObject({ step, ...room, ...extra }),
        payloadResponseOnly: true,
        resultPath: '$.result',
      })
    const bedtimeFlow = new sfn.StateMachine(this, 'BedtimeFlow', {
      stateMachineName: 'subahtak-bedtime',
      timeout: cdk.Duration.minutes(5),
      tracingEnabled: true,
      definitionBody: sfn.DefinitionBody.fromChainable(
        new sfn.Choice(this, 'Warning or all good?')
          .when(sfn.Condition.stringEquals('$.detail-type', 'ForecastSafe'), say('Say: safe tonight', 'safe'))
          .otherwise(say('Say: bedtime warning in Hindi', 'bedtime', { 'at.$': '$.detail.at', 'cause.$': '$.detail.cause' })),
      ),
    })

    // ── Step Functions: the night alert chain ──
    const incident = { ...room, 'incidentId.$': '$.detail.incidentId' }
    const waitFor = (sid: string, step: string, seconds: number) =>
      new tasks.LambdaInvoke(this, sid, {
        lambdaFunction: notify,
        integrationPattern: sfn.IntegrationPattern.WAIT_FOR_TASK_TOKEN,
        payload: sfn.TaskInput.fromObject({ step, ...incident, taskToken: sfn.JsonPath.taskToken }),
        resultPath: '$.result',
        taskTimeout: sfn.Timeout.duration(cdk.Duration.seconds(seconds)),
      })
    const run = (sid: string, step: string, resultPath = '$.result') =>
      new tasks.LambdaInvoke(this, sid, {
        lambdaFunction: notify,
        payload: sfn.TaskInput.fromObject({ step, ...incident }),
        payloadResponseOnly: true,
        resultPath,
      })
    const airClear = sfn.Condition.booleanEquals('$.air.clear', true)
    const acked = sfn.Condition.booleanEquals('$.result.ack', true)

    const close = run('All clear: tell everyone, fan off', 'close')
    const unresolved = run('Still bad after two hours', 'unresolved')
    const counter = new sfn.Pass(this, 'Start watching the air', { result: sfn.Result.fromObject({ n: 0 }), resultPath: '$.loop' })
    const tick = new sfn.Pass(this, 'Next look', { parameters: { 'n.$': 'States.MathAdd($.loop.n, 1)' }, resultPath: '$.loop' })
    const wait = new sfn.Wait(this, 'Wait 20 s', { time: sfn.WaitTime.duration(cdk.Duration.seconds(20)) })
    const look = run('Has the air cleared?', 'check', '$.air')
    counter.next(wait)
    wait.next(look)
    look.next(new sfn.Choice(this, 'Clear for two minutes?').when(airClear, close).when(sfn.Condition.numberGreaterThan('$.loop.n', 360), unresolved).otherwise(tick.next(wait)))

    const everyone = run('Message everyone', 'everyone').next(counter)
    const neighbour = waitFor('Neighbour: knock on the door (3 min)', 'neighbour', 180)
    neighbour.addCatch(everyone, { errors: ['States.ALL'], resultPath: '$.error' })
    neighbour.next(new sfn.Choice(this, 'Neighbour responded?').when(acked, counter).otherwise(everyone))

    const checkBeforeNeighbour = run('Cleared before the neighbour step?', 'check', '$.air')
    checkBeforeNeighbour.next(new sfn.Choice(this, 'Clear before the neighbour?').when(airClear, close).otherwise(neighbour))

    const family = waitFor('Family: Telegram voice alert (2 min)', 'family', 120)
    family.addCatch(checkBeforeNeighbour, { errors: ['States.ALL'], resultPath: '$.error' })
    family.next(new sfn.Choice(this, 'Family responded?').when(acked, counter).otherwise(checkBeforeNeighbour))

    const checkBeforeFamily = run('Did the fan clear it?', 'check', '$.air')
    checkBeforeFamily.next(new sfn.Choice(this, 'Clear before the family?').when(airClear, close).otherwise(family))

    const alarm = waitFor('Room: alarm, Hindi voice, fan on (1 min)', 'room-alarm', 60)
    alarm.addCatch(checkBeforeFamily, { errors: ['States.ALL'], resultPath: '$.error' })
    alarm.next(counter)

    const nightFlow = new sfn.StateMachine(this, 'NightFlow', {
      stateMachineName: 'subahtak-night-alert',
      timeout: cdk.Duration.hours(3),
      tracingEnabled: true,
      definitionBody: sfn.DefinitionBody.fromChainable(alarm),
    })

    new events.Rule(this, 'BedtimeRule', {
      eventBus: bus,
      eventPattern: { source: ['subahtak.room'], detailType: ['BedtimeWarning', 'ForecastSafe'] },
      targets: [new targets.SfnStateMachine(bedtimeFlow)],
    })
    new events.Rule(this, 'DangerRule', {
      eventBus: bus,
      eventPattern: { source: ['subahtak.room'], detailType: ['AirDangerous'] },
      targets: [new targets.SfnStateMachine(nightFlow)],
    })

    // ── HTTP API ──
    const http = new HttpApi(this, 'Api', {
      apiName: 'subahtak',
      corsPreflight: {
        allowOrigins: ['*'],
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.POST, CorsHttpMethod.OPTIONS],
        allowHeaders: ['content-type', 'x-admin-pin'],
      },
    })
    const apiIntegration = new HttpLambdaIntegration('ApiFn', api)
    http.addRoutes({ path: '/rooms/{proxy+}', methods: [HttpMethod.GET, HttpMethod.POST], integration: apiIntegration })
    // the air model (SageMaker) for the planner and the 200-night test
    http.addRoutes({ path: '/air', methods: [HttpMethod.POST], integration: apiIntegration })
    http.addRoutes({ path: '/telegram', methods: [HttpMethod.POST], integration: new HttpLambdaIntegration('TelegramFn', telegram) })
    const stage = http.defaultStage?.node.defaultChild as CfnStage
    stage.defaultRouteSettings = { throttlingBurstLimit: 40, throttlingRateLimit: 20 }

    // ── web hosting (manual deploys from scripts/publish-web.mjs) ──
    const site = new amplify.CfnApp(this, 'Site', {
      name: 'subahtak',
      platform: 'WEB',
      customRules: [{ source: '</^[^.]+$|\\.(?!(css|js|png|svg|ico|json|txt|woff2|webmanifest|mp3)$)([^.]+$)/>', target: '/index.html', status: '200' }],
    })
    const branch = new amplify.CfnBranch(this, 'SiteMain', { appId: site.attrAppId, branchName: 'main', stage: 'PRODUCTION', enableAutoBuild: false })

    // ── watching it run ──
    const topic = new sns.Topic(this, 'Alarms', { topicName: 'subahtak-alarms' })
    if (props.alertEmail) topic.addSubscription(new subs.EmailSubscription(props.alertEmail))
    const notifyAlarm = new cwActions.SnsAction(topic)
    const fnErrors = (f: lambda.Function, name: string) =>
      new cw.Alarm(this, `${name}Errors`, {
        alarmName: `subahtak-${name}-errors`,
        metric: f.metricErrors({ period: cdk.Duration.minutes(5) }),
        threshold: 1,
        evaluationPeriods: 1,
        treatMissingData: cw.TreatMissingData.NOT_BREACHING,
      }).addAlarmAction(notifyAlarm)
    fnErrors(ingest, 'ingest')
    fnErrors(notify, 'notify')
    fnErrors(api, 'api')
    new cw.Alarm(this, 'NightFlowFailed', {
      alarmName: 'subahtak-night-alert-failed',
      metric: nightFlow.metricFailed({ period: cdk.Duration.minutes(5) }),
      threshold: 1,
      evaluationPeriods: 1,
      treatMissingData: cw.TreatMissingData.NOT_BREACHING,
    }).addAlarmAction(notifyAlarm)

    const NS = 'SubahTak'
    const filter = (fid: string, group: logs.ILogGroup, metric: string, name: string, value = '1') =>
      new logs.MetricFilter(this, fid, {
        logGroup: group,
        metricNamespace: NS,
        metricName: name,
        metricValue: value,
        filterPattern: logs.FilterPattern.stringValue('$.metric', '=', metric),
      })
    filter('WarningsMetric', ingest.logGroup, 'bedtime-warning', 'BedtimeWarnings')
    filter('DangerMetric', ingest.logGroup, 'air-dangerous', 'DangerousAir')
    filter('BedrockCalls', notify.logGroup, 'bedrock', 'BedrockCalls')
    filter('BedrockOk', notify.logGroup, 'bedrock', 'BedrockAnswered', '$.ok')
    filter('BedrockLatency', notify.logGroup, 'bedrock', 'BedrockLatencyMs', '$.latencyMs')
    const m = (name: string, stat = 'Sum') => new cw.Metric({ namespace: NS, metricName: name, statistic: stat, period: cdk.Duration.minutes(5) })
    new cw.Dashboard(this, 'Dashboard', {
      dashboardName: 'subahtak',
      widgets: [
        [
          new cw.GraphWidget({ title: 'Readings forecast (ingest)', left: [ingest.metricInvocations()], right: [ingest.metricDuration()] }),
          new cw.GraphWidget({ title: 'Bedtime warnings and dangerous air', left: [m('BedtimeWarnings'), m('DangerousAir')] }),
        ],
        [
          new cw.GraphWidget({ title: 'Alert chains', left: [nightFlow.metricStarted(), nightFlow.metricSucceeded(), nightFlow.metricFailed()] }),
          new cw.GraphWidget({ title: 'Bedrock wording', left: [m('BedrockCalls'), m('BedrockAnswered')], right: [m('BedrockLatencyMs', 'Average')] }),
        ],
      ],
    })

    if (props.alertEmail) {
      new budgets.CfnBudget(this, 'Budget', {
        budget: { budgetName: 'subahtak-monthly', budgetType: 'COST', timeUnit: 'MONTHLY', budgetLimit: { amount: props.monthlyBudgetUsd, unit: 'USD' } },
        notificationsWithSubscribers: [50, 100].map((threshold) => ({
          notification: { notificationType: 'ACTUAL', comparisonOperator: 'GREATER_THAN', threshold, thresholdType: 'PERCENTAGE' },
          subscribers: [{ subscriptionType: 'EMAIL', address: props.alertEmail! }],
        })),
      })
    }

    const out = (key: string, value: string) => new cdk.CfnOutput(this, key, { value })
    out('ApiUrl', http.apiEndpoint)
    out('SiteUrl', `https://main.${site.attrDefaultDomain}`)
    out('AmplifyAppId', site.attrAppId)
    out('AmplifyBranch', branch.branchName)
    out('IotEndpoint', iotEndpoint)
    out('AudioBucket', audio.bucketName)
    out('MlBucket', ml.bucketName)
    out('SageMakerRoleArn', sagemakerRole.roleArn)
    out('RoomsTable', rooms.tableName)
    out('Region', region)
  }
}
