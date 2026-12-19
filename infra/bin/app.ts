#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib'
import { SubahTakStack } from '../lib/stack'
import { SubahTakBoxStack } from '../lib/box-stack'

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
// boxes on Wi-Fi: their thing type, group and least-privilege policy (each box's own thing comes from scripts/provision-box.mjs)
new SubahTakBoxStack(app, 'SubahTakBox', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1' },
  description: 'Subah Tak: the thing type, group and policy for room boxes that connect to AWS IoT Core over Wi-Fi',
})
cdk.Tags.of(app).add('project', 'subahtak')
