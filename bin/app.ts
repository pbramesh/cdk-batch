#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { BatchStack } from '../lib/batch-stack';
import { BatchStackConfig, validateConfig } from '../lib/types';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Load and validate configuration from environment-specific JSON file
 */
function loadConfiguration(envName: string): BatchStackConfig {
  const configPath = path.join(__dirname, '..', 'config', `${envName}.json`);

  // Check if configuration file exists
  if (!fs.existsSync(configPath)) {
    throw new Error(
      `Configuration file not found: ${configPath}\n` +
        `Available environments: ${getAvailableEnvironments().join(', ')}\n` +
        `Usage: cdk deploy -c env=${envName}`
    );
  }

  let rawConfig: any;
  try {
    const configContent = fs.readFileSync(configPath, 'utf8');
    rawConfig = JSON.parse(configContent);
  } catch (error) {
    throw new Error(`Failed to parse configuration file ${configPath}: ${error}`);
  }

  // Validate configuration
  const validationResult = validateConfig(rawConfig);
  if (!validationResult.isValid) {
    const errorMessages = validationResult.errors
      .map(
        error =>
          `  - ${error.field}: ${error.message}${error.value !== undefined ? ` (got: ${JSON.stringify(error.value)})` : ''}`
      )
      .join('\n');

    throw new Error(
      `Configuration validation failed for ${configPath}:\n${errorMessages}\n\n` +
        `Please fix the configuration errors and try again.`
    );
  }

  return rawConfig as BatchStackConfig;
}

/**
 * Get list of available environment configuration files
 */
function getAvailableEnvironments(): string[] {
  const configDir = path.join(__dirname, '..', 'config');
  if (!fs.existsSync(configDir)) {
    return [];
  }

  return fs
    .readdirSync(configDir)
    .filter(file => file.endsWith('.json'))
    .map(file => path.basename(file, '.json'));
}

/**
 * Validate environment context and configuration consistency
 */
function validateEnvironmentConsistency(config: BatchStackConfig, envName: string): void {
  if (config.envName !== envName) {
    console.warn(
      `Warning: Environment name mismatch. ` +
        `Context env='${envName}' but config.envName='${config.envName}'. ` +
        `Using config.envName='${config.envName}'.`
    );
  }
}

// Initialize CDK App
const app = new cdk.App();

// Get environment from context with fallback to 'dev'
const envName = app.node.tryGetContext('env') || 'dev';

console.log(`Loading configuration for environment: ${envName}`);

// Load and validate configuration
const config = loadConfiguration(envName);

// Validate environment consistency
validateEnvironmentConsistency(config, envName);

// Log configuration summary (without sensitive data)
console.log(`Configuration loaded successfully:`);
console.log(`  Project: ${config.projectKey}`);
console.log(`  Environment: ${config.envName}`);
console.log(`  Region: ${config.region}`);
console.log(`  ECR: ${config.ecr.create ? 'Create new' : 'Import existing'}`);
console.log(`  Batch Compute: ${config.batch.compute.create ? 'Create new' : 'Import existing'}`);
console.log(
  `  Batch Job Queue: ${config.batch.jobQueue.create ? 'Create new' : 'Import existing'}`
);
console.log(`  Scheduler: ${config.scheduler.enabled ? 'Enabled' : 'Disabled'}`);
console.log(`  Notifications: ${config.notifications.emails.length} email(s) configured`);

// Create stack with validated configuration
new BatchStack(app, `${config.projectKey}-${config.envName}-batch`, {
  config,
  env: {
    account: config.account,
    region: config.region,
  },
  description: `AWS Batch infrastructure for ${config.projectKey} ${config.envName} environment`,
  tags: {
    Project: config.projectKey,
    Environment: config.envName,
    Owner: 'DevOps',
    ManagedBy: 'CDK',
  },
});
