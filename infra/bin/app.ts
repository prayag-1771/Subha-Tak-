#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib'
import { SubahTakStack } from '../lib/stack'
import { SubahTakPhoneStack } from '../lib/phone-stack'
import { SubahTakBoxStack } from '../lib/box-stack'
import { SubahTakWardStack } from '../lib/ward-stack'
import { SubahTakAskStack } from '../lib/ask-stack'

const app = new cdk.App()
const ctx = (key: string): string | undefined => app.node.tryGetContext(key)

new SubahTakStack(app, 'SubahTak', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1' },
  description: 'Subah Tak: bedtime forecast and night alert chain for rooms warmed by fuel heaters',
  alertEmail: ctx('alertEmail'),
  // Amazon Nova Lite through the US cross-region profile; any Converse-capable model works (-c bedrockModel=…)
  bedrockModel: ctx('bedrockModel') ?? 'us.amazon.nova-lite-v1:0',
  monthlyBudgetUsd: Number(ctx('budget') ?? 10),
})
// Its own stack: deploy it alone with `cdk deploy SubahTakPhone --exclusively` (scripts/deploy-phone.mjs does this)
new SubahTakPhoneStack(app, 'SubahTakPhone', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1' },
  description: 'Subah Tak by phone: the bedtime call, the neighbour call and the nightly check (no phone number claimed)',
  apiUrl: ctx('apiUrl'),
  connect: ctx('connect') !== 'off',
})
// boxes on Wi-Fi: their thing type, group and least-privilege policy (each box's own thing comes from scripts/provision-box.mjs)
new SubahTakBoxStack(app, 'SubahTakBox', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1' },
  description: 'Subah Tak: the thing type, group and policy for room boxes that connect to AWS IoT Core over Wi-Fi',
})
// the health worker's cold-night view, deployed on its own: node scripts/deploy-ward.mjs
new SubahTakWardStack(app, 'SubahTakWard', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1' },
  description: 'Subah Tak: the health worker cold-night list, its sign-in, API and map key',
  siteUrl: ctx('siteUrl') ?? 'https://main.d1lzu6jxaicne3.amplifyapp.com',
  loginPrefix: ctx('wardLogin') ?? 'subahtak-ward',
  mainApiUrl: ctx('mainApiUrl'),
})
// Ask Subah Tak, deployed on its own: cdk deploy SubahTakAsk --exclusively
new SubahTakAskStack(app, 'SubahTakAsk', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1' },
  description: 'Subah Tak: questions answered from vetted Hindi and English documents, screened by a Bedrock guardrail',
  // in-region id: this account's free plan cannot use cross-Region inference profiles
  model: ctx('askModel') ?? 'amazon.nova-lite-v1:0',
})
cdk.Tags.of(app).add('project', 'subahtak')
