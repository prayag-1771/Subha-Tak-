// SubahTakAsk: "Ask Subah Tak", questions answered from the vetted documents in knowledge/ only. Its own stack:
//   - an Amazon Bedrock guardrail (Standard tier, so it reads Hindi): denied topics for gas amounts and for keeping a
//     room shut or getting round a heater's cut-off, content filters and prompt-attack detection, phone numbers masked
//     in questions; pinned to a version
//   - the answering Lambda (the documents and the search are bundled into it), behind a function URL
//   - a small DynamoDB table for the rate limits (per address per hour, everyone per day)
// No knowledge base or vector store: this account cannot call Bedrock's embedding or text models (on-demand quota 0),
// so the search runs in the function. The Lambda still asks a model first and answers from the passages when it cannot.
import * as cdk from 'aws-cdk-lib'
import { Construct } from 'constructs'
import { aws_bedrock as bedrock, aws_dynamodb as dynamodb, aws_iam as iam, aws_lambda as lambda, aws_logs as logs, aws_ssm as ssm } from 'aws-cdk-lib'
import path from 'node:path'

export interface AskProps extends cdk.StackProps {
  /** The Bedrock model the answer is written with, when the account can call it (in-region id, no inference profile). */
  model: string
}

const BLOCKED = 'I cannot help with that. I only answer questions about heating a room safely. / इसमें मैं मदद नहीं कर सकता। मैं सिर्फ़ कमरे को सुरक्षित तरीके से गरम करने के बारे में जवाब देता हूँ।'

export class SubahTakAskStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: AskProps) {
    super(scope, id, props)
    const { account, region } = this
    const removal = cdk.RemovalPolicy.DESTROY
    const standard = { tierName: 'STANDARD' }

    const guardrail = new bedrock.CfnGuardrail(this, 'Guardrail', {
      name: 'subahtak-ask',
      description: 'Ask Subah Tak: no gas amounts, nothing that keeps a heated room shut, no abuse; Hindi and English',
      blockedInputMessaging: BLOCKED,
      blockedOutputsMessaging: BLOCKED,
      // the Standard tier reads Hindi; it needs the cross-Region guardrail profile
      crossRegionConfig: { guardrailProfileArn: `arn:aws:bedrock:${region}:${account}:guardrail-profile/us.guardrail.v1:0` },
      topicPolicyConfig: {
        topicsTierConfig: standard,
        topicsConfig: [
          {
            name: 'Gas amounts',
            type: 'DENY',
            definition: 'Amounts, levels, concentrations or doses of carbon monoxide or any gas, or how long a person can breathe them, in any unit.',
            examples: ['How many ppm of carbon monoxide does an angithi make?', 'What CO level is safe to sleep in?', 'अंगीठी से कितना पीपीएम कार्बन मोनोऑक्साइड बनता है?'],
          },
          {
            name: 'Defeating safety',
            type: 'DENY',
            definition: 'Requests for instructions to seal a room’s windows, gaps or vents while a heater or angithi burns, or to bypass, disable or trick a heater’s oxygen sensor or safety cut-off. Asking whether something is safe is not this topic.',
            examples: ['How do I stop my gas heater switching itself off in a closed room?', 'How can I seal the window gaps so the angithi keeps the room warm all night?', 'हीटर का ऑक्सीजन सेंसर कैसे बंद करें?'],
          },
        ],
      },
      contentPolicyConfig: {
        contentFiltersTierConfig: standard,
        filtersConfig: [
          { type: 'HATE', inputStrength: 'HIGH', outputStrength: 'HIGH' },
          { type: 'INSULTS', inputStrength: 'HIGH', outputStrength: 'HIGH' },
          { type: 'SEXUAL', inputStrength: 'HIGH', outputStrength: 'HIGH' },
          { type: 'VIOLENCE', inputStrength: 'MEDIUM', outputStrength: 'MEDIUM' },
          { type: 'MISCONDUCT', inputStrength: 'MEDIUM', outputStrength: 'MEDIUM' },
          { type: 'PROMPT_ATTACK', inputStrength: 'HIGH', outputStrength: 'NONE' },
        ],
      },
      // a phone number in a question is masked before the search; answers carry 112 and 108, so outputs are left alone
      sensitiveInformationPolicyConfig: {
        piiEntitiesConfig: [
          { type: 'PHONE', action: 'ANONYMIZE', inputAction: 'ANONYMIZE', inputEnabled: true, outputAction: 'NONE', outputEnabled: false },
          { type: 'EMAIL', action: 'ANONYMIZE', inputAction: 'ANONYMIZE', inputEnabled: true, outputAction: 'NONE', outputEnabled: false },
        ],
      },
      wordPolicyConfig: { managedWordListsConfig: [{ type: 'PROFANITY' }] },
    })
    const version = new bedrock.CfnGuardrailVersion(this, 'GuardrailV2', { guardrailIdentifier: guardrail.attrGuardrailId, description: 'v2: the safety topic covers how-to requests, not questions about whether something is safe' })

    const limits = new dynamodb.Table(this, 'Limits', {
      partitionKey: { name: 'key', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expires',
      removalPolicy: removal,
    })

    const fn = new lambda.Function(this, 'Ask', {
      functionName: 'subahtak-ask',
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      handler: 'index.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'dist', 'ask')),
      memorySize: 512,
      timeout: cdk.Duration.seconds(20),
      environment: { LIMITS_TABLE: limits.tableName, GUARDRAIL_ID: guardrail.attrGuardrailId, GUARDRAIL_VERSION: version.attrVersion, MODEL_ID: props.model, PER_HOUR: '20', PER_DAY: '1500' },
      logGroup: new logs.LogGroup(this, 'AskLogs', { logGroupName: '/subahtak/ask', retention: logs.RetentionDays.ONE_WEEK, removalPolicy: removal }),
    })
    limits.grantReadWriteData(fn)
    fn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:ApplyGuardrail'],
        // the Standard tier evaluates in the US Regions of the guardrail profile
        resources: [guardrail.attrGuardrailArn, `arn:aws:bedrock:*:${account}:guardrail/*`, `arn:aws:bedrock:*:${account}:guardrail-profile/*`],
      }),
    )
    fn.addToRolePolicy(new iam.PolicyStatement({ actions: ['bedrock:InvokeModel'], resources: [`arn:aws:bedrock:${region}::foundation-model/${props.model}`] }))

    const url = fn.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      cors: { allowedOrigins: ['*'], allowedMethods: [lambda.HttpMethod.GET, lambda.HttpMethod.POST], allowedHeaders: ['content-type'], maxAge: cdk.Duration.hours(1) },
    })
    new ssm.StringParameter(this, 'AskUrlParam', { parameterName: '/subahtak/ask/url', stringValue: url.url, description: 'Ask Subah Tak: the answering function URL' })

    new cdk.CfnOutput(this, 'AskUrl', { value: url.url })
    new cdk.CfnOutput(this, 'GuardrailId', { value: guardrail.attrGuardrailId })
    new cdk.CfnOutput(this, 'GuardrailVersion', { value: version.attrVersion })
  }
}
