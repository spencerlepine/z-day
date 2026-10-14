#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { ZDayWebsiteStack } from './website-stack';
import { config } from './config';

const app = new cdk.App();

new ZDayWebsiteStack(app, config.stackId, {
  env: {
    account: config.accountId,
    region: config.region,
  },
  description: 'Z-Day game website hosting infrastructure',
});
