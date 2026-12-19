#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib'
import { SubahTakStack } from '../lib/stack'
import { SubahTakPhoneStack } from '../lib/phone-stack'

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
cdk.Tags.of(app).add('project', 'subahtak')
