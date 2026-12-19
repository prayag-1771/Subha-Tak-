#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib'
import { SubahTakStack } from '../lib/stack'
import { SubahTakWardStack } from '../lib/ward-stack'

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
// the health worker's cold-night view, deployed on its own: node scripts/deploy-ward.mjs
new SubahTakWardStack(app, 'SubahTakWard', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1' },
  description: 'Subah Tak: the health worker cold-night list, its sign-in, API and map key',
  siteUrl: ctx('siteUrl') ?? 'https://main.d1lzu6jxaicne3.amplifyapp.com',
  loginPrefix: ctx('wardLogin') ?? 'subahtak-ward',
  mainApiUrl: ctx('mainApiUrl'),
})
cdk.Tags.of(app).add('project', 'subahtak')
