import * as cdk from 'aws-cdk-lib'
import { Construct } from 'constructs'
import { aws_cognito as cognito, aws_dynamodb as dynamodb, aws_iam as iam, aws_lambda as lambda, aws_location as location, aws_logs as logs } from 'aws-cdk-lib'
import { CfnStage, CorsHttpMethod, HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2'
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers'
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations'
import path from 'node:path'

export interface WardProps extends cdk.StackProps {
  /** The site, for the sign-in's return address, the API's CORS and the map key's referers. */
  siteUrl: string
  /** Prefix of the Cognito managed-login domain: <prefix>.auth.<region>.amazoncognito.com. */
  loginPrefix: string
  /** The main stack's HTTP API, read by URL (no cross-stack export): the live demo room stands in for one box. */
  mainApiUrl?: string
}

/**
 * The health worker's cold-night view, in its own stack:
 *   web page (/ward) → Cognito managed login (auth code + PKCE) → HTTP API with a JWT authorizer → Lambda ward
 *   ward → Open-Meteo (tonight's temperatures, cached per evening in DynamoDB) · SageMaker air model · the demo room
 *   web page → Amazon Location Service map tiles, with an API key that only works from the site
 */
export class SubahTakWardStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: WardProps) {
    super(scope, id, props)
    const { account, region } = this
    const removal = cdk.RemovalPolicy.DESTROY
    const site = props.siteUrl.replace(/\/$/, '')
    const local = ['http://localhost:4183', 'http://localhost:5173']

    // ── tonight's forecast and the air model's answers, kept per evening ──
    const cache = new dynamodb.Table(this, 'Cache', {
      partitionKey: { name: 'key', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expires',
      removalPolicy: removal,
    })

    // ── health workers sign in; nobody signs themselves up, the admin invites them ──
    const pool = new cognito.UserPool(this, 'Workers', {
      userPoolName: 'subahtak-ward-workers',
      featurePlan: cognito.FeaturePlan.ESSENTIALS,
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: { email: { required: true, mutable: true } },
      mfa: cognito.Mfa.OPTIONAL,
      mfaSecondFactor: { otp: true, sms: false },
      passwordPolicy: { minLength: 12, requireLowercase: true, requireUppercase: true, requireDigits: true, requireSymbols: false, tempPasswordValidity: cdk.Duration.days(7) },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      userInvitation: {
        emailSubject: 'Subah Tak: your health-worker sign-in',
        emailBody: `You can now sign in to Subah Tak's cold-night list at ${site}/ward. Your username is {username} and your temporary password is {####}. You will be asked to choose your own.`,
      },
      removalPolicy: removal,
    })
    const domain = pool.addDomain('Login', { cognitoDomain: { domainPrefix: props.loginPrefix }, managedLoginVersion: cognito.ManagedLoginVersion.NEWER_MANAGED_LOGIN })
    const back = [`${site}/ward`, ...local.map((u) => `${u}/ward`)]
    const client = pool.addClient('Site', {
      userPoolClientName: 'subahtak-ward-site',
      generateSecret: false,
      // the page uses managed login; admin sign-in (IAM only) lets the deploy script check the API end to end
      authFlows: { adminUserPassword: true },
      oAuth: { flows: { authorizationCodeGrant: true }, scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL], callbackUrls: back, logoutUrls: back },
      supportedIdentityProviders: [cognito.UserPoolClientIdentityProvider.COGNITO],
      accessTokenValidity: cdk.Duration.hours(1),
      idTokenValidity: cdk.Duration.hours(1),
      refreshTokenValidity: cdk.Duration.hours(12),
      enableTokenRevocation: true,
      preventUserExistenceErrors: true,
    })
    // managed login needs a style for each app client; Cognito's own look
    new cognito.CfnManagedLoginBranding(this, 'LoginStyle', { userPoolId: pool.userPoolId, clientId: client.userPoolClientId, useCognitoProvidedValues: true })

    // ── the function behind the list ──
    const airEndpoint = 'subahtak-air'
    const fn = new lambda.Function(this, 'Ward', {
      functionName: 'subahtak-ward',
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      handler: 'index.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'dist', 'ward')),
      memorySize: 256,
      // Open-Meteo and the air model's serverless endpoint can each take a few seconds when cold
      timeout: cdk.Duration.seconds(25),
      environment: { CACHE_TABLE: cache.tableName, AIR_ENDPOINT: airEndpoint, MAIN_API_URL: props.mainApiUrl ?? '' },
      logGroup: new logs.LogGroup(this, 'WardLogs', { logGroupName: '/subahtak/ward', retention: logs.RetentionDays.ONE_WEEK, removalPolicy: removal }),
    })
    cache.grantReadWriteData(fn)
    fn.addToRolePolicy(new iam.PolicyStatement({ actions: ['sagemaker:InvokeEndpoint'], resources: [`arn:aws:sagemaker:${region}:${account}:endpoint/${airEndpoint}`] }))

    // ── its own HTTP API: the ward data only for a signed-in worker ──
    const http = new HttpApi(this, 'Api', {
      apiName: 'subahtak-ward',
      corsPreflight: { allowOrigins: [site, ...local], allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.OPTIONS], allowHeaders: ['authorization', 'content-type'], maxAge: cdk.Duration.hours(1) },
    })
    http.addRoutes({
      path: '/ward',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration('WardFn', fn),
      authorizer: new HttpUserPoolAuthorizer('Worker', pool, { userPoolClients: [client], userPoolRegion: region }),
    })
    const stage = http.defaultStage?.node.defaultChild as CfnStage
    stage.defaultRouteSettings = { throttlingBurstLimit: 20, throttlingRateLimit: 10 }

    // ── the map: Amazon Location Service tiles, with a key that only fetches tiles and only from the site ──
    const mapKey = new location.CfnAPIKey(this, 'MapKey', {
      keyName: 'subahtak-ward-map',
      description: 'Map tiles for the Subah Tak health-worker page, from the site only',
      noExpiry: true,
      restrictions: {
        allowActions: ['geo-maps:GetTile'],
        allowResources: [`arn:aws:geo-maps:${region}::provider/default`],
        allowReferers: [`${site}/*`, 'http://localhost:*'],
      },
    })

    const out = (key: string, value: string) => new cdk.CfnOutput(this, key, { value })
    out('WardApiUrl', http.apiEndpoint)
    out('UserPoolId', pool.userPoolId)
    out('UserPoolClientId', client.userPoolClientId)
    out('LoginDomain', `${domain.domainName}.auth.${region}.amazoncognito.com`)
    out('MapKeyName', mapKey.keyName)
    out('CacheTable', cache.tableName)
    out('Region', region)
  }
}
