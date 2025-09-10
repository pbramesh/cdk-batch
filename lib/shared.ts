import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { BatchStackConfig, ValidationError } from './types';

/**
 * Shared utilities and helper functions for the AWS Batch CDK Stack
 */

// ============================================================================
// RESOURCE TAGGING UTILITIES
// ============================================================================

/**
 * Standard tags applied to all resources in the stack
 */
export interface StandardTags {
  Project: string;
  Env: string;
  Owner: string;
}

/**
 * Creates standard tags for all resources based on configuration
 * Requirements: 8.1, 8.2, 8.3
 */
export function createStandardTags(config: BatchStackConfig): StandardTags {
  return {
    Project: config.projectKey,
    Env: config.envName,
    Owner: 'DevOps',
  };
}

/**
 * Applies standard tags to a CDK construct
 * Requirements: 8.1, 8.2, 8.3
 */
export function applyStandardTags(construct: Construct, config: BatchStackConfig): void {
  const tags = createStandardTags(config);

  Object.entries(tags).forEach(([key, value]) => {
    cdk.Tags.of(construct).add(key, value);
  });
}

/**
 * Applies custom tags in addition to standard tags
 * Requirements: 8.1, 8.2, 8.3
 */
export function applyCustomTags(
  construct: Construct,
  config: BatchStackConfig,
  customTags: Record<string, string> = {}
): void {
  // Apply standard tags first
  applyStandardTags(construct, config);

  // Apply custom tags
  Object.entries(customTags).forEach(([key, value]) => {
    cdk.Tags.of(construct).add(key, value);
  });
}

// ============================================================================
// ARN PARSING AND VALIDATION FUNCTIONS
// ============================================================================

/**
 * Parsed ARN components
 */
export interface ParsedArn {
  partition: string;
  service: string;
  region: string;
  accountId: string;
  resourceType: string;
  resourceName: string;
  fullResource: string;
}

/**
 * Parses an AWS ARN into its components
 * Requirements: 8.1, 8.2, 8.3
 */
export function parseArn(arn: string): ParsedArn {
  const arnRegex = /^arn:([^:]+):([^:]+):([^:]*):([^:]*):(.+)$/;
  const match = arn.match(arnRegex);

  if (!match) {
    throw new Error(`Invalid ARN format: ${arn}`);
  }

  const [, partition, service, region, accountId, resource] = match;

  // Parse resource part (can be "type/name" or "type:name" or just "name")
  let resourceType = '';
  let resourceName = '';

  if (resource.includes('/')) {
    const parts = resource.split('/');
    resourceType = parts[0];
    resourceName = parts.slice(1).join('/');
  } else if (resource.includes(':')) {
    const parts = resource.split(':');
    resourceType = parts[0];
    resourceName = parts.slice(1).join(':');
  } else {
    resourceName = resource;
  }

  return {
    partition,
    service,
    region,
    accountId,
    resourceType,
    resourceName,
    fullResource: resource,
  };
}

/**
 * Validates if a string is a valid AWS ARN format
 * Requirements: 8.1, 8.2, 8.3
 */
export function isValidArn(arn: string): boolean {
  try {
    parseArn(arn);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates ECR repository ARN format
 * Requirements: 8.1, 8.2, 8.3
 */
export function isValidEcrArn(arn: string): boolean {
  if (!isValidArn(arn)) {
    return false;
  }

  try {
    const parsed = parseArn(arn);
    return (
      parsed.service === 'ecr' &&
      parsed.resourceType === 'repository' &&
      parsed.resourceName.length > 0
    );
  } catch {
    return false;
  }
}

/**
 * Validates Batch compute environment ARN format
 * Requirements: 8.1, 8.2, 8.3
 */
export function isValidBatchComputeEnvironmentArn(arn: string): boolean {
  if (!isValidArn(arn)) {
    return false;
  }

  try {
    const parsed = parseArn(arn);
    return (
      parsed.service === 'batch' &&
      parsed.resourceType === 'compute-environment' &&
      parsed.resourceName.length > 0
    );
  } catch {
    return false;
  }
}

/**
 * Validates Batch job queue ARN format
 * Requirements: 8.1, 8.2, 8.3
 */
export function isValidBatchJobQueueArn(arn: string): boolean {
  if (!isValidArn(arn)) {
    return false;
  }

  try {
    const parsed = parseArn(arn);
    return (
      parsed.service === 'batch' &&
      parsed.resourceType === 'job-queue' &&
      parsed.resourceName.length > 0
    );
  } catch {
    return false;
  }
}

// ============================================================================
// CONFIGURATION VALIDATION HELPERS WITH TYPE GUARDS
// ============================================================================

/**
 * Type guard to check if a value is a string
 * Requirements: 8.1, 8.2, 8.3
 */
export function isString(value: any): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Type guard to check if a value is a positive number
 * Requirements: 8.1, 8.2, 8.3
 */
export function isPositiveNumber(value: any): value is number {
  return typeof value === 'number' && value > 0;
}

/**
 * Type guard to check if a value is a non-negative number
 * Requirements: 8.1, 8.2, 8.3
 */
export function isNonNegativeNumber(value: any): value is number {
  return typeof value === 'number' && value >= 0;
}

/**
 * Type guard to check if a value is a boolean
 * Requirements: 8.1, 8.2, 8.3
 */
export function isBoolean(value: any): value is boolean {
  return typeof value === 'boolean';
}

/**
 * Type guard to check if a value is a non-empty array
 * Requirements: 8.1, 8.2, 8.3
 */
export function isNonEmptyArray(value: any): value is any[] {
  return Array.isArray(value) && value.length > 0;
}

/**
 * Type guard to check if a value is a valid AWS account ID
 * Requirements: 8.1, 8.2, 8.3
 */
export function isValidAwsAccountId(value: any): value is string {
  return isString(value) && /^\d{12}$/.test(value);
}

/**
 * Type guard to check if a value is a valid email address
 * Requirements: 8.1, 8.2, 8.3
 */
export function isValidEmail(value: any): value is string {
  if (!isString(value)) {
    return false;
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(value);
}

/**
 * Type guard to check if a value is a valid Fargate CPU value
 * Requirements: 8.1, 8.2, 8.3
 */
export function isValidFargateCpu(value: any): value is number {
  const validCpuValues = [256, 512, 1024, 2048, 4096];
  return validCpuValues.includes(value);
}

/**
 * Type guard to check if a value is a valid compute environment type
 * Requirements: 8.1, 8.2, 8.3
 */
export function isValidComputeEnvironmentType(value: any): value is 'FARGATE' | 'FARGATE_SPOT' {
  return value === 'FARGATE' || value === 'FARGATE_SPOT';
}

// ============================================================================
// CONDITIONAL RESOURCE CREATION LOGIC
// ============================================================================

/**
 * Options for import-or-create resource logic
 */
export interface ImportOrCreateOptions<T> {
  create: boolean;
  createFn: () => T;
  importFn: () => T;
  resourceType: string;
}

/**
 * Generic utility for conditional resource creation or import
 * Requirements: 8.1, 8.2, 8.3
 */
export function importOrCreate<T>(options: ImportOrCreateOptions<T>): T {
  const { create, createFn, importFn, resourceType } = options;

  try {
    if (create) {
      return createFn();
    } else {
      return importFn();
    }
  } catch (error) {
    throw new Error(`Failed to ${create ? 'create' : 'import'} ${resourceType}: ${error}`);
  }
}

/**
 * Validates that required fields are present for create mode
 * Requirements: 8.1, 8.2, 8.3
 */
export function validateCreateModeFields(
  config: any,
  requiredFields: string[],
  resourceType: string
): ValidationError[] {
  const errors: ValidationError[] = [];

  requiredFields.forEach(field => {
    const value = getNestedValue(config, field);
    if (value === undefined || value === null || value === '') {
      errors.push({
        field,
        message: `${field} is required when creating ${resourceType}`,
        value,
      });
    }
  });

  return errors;
}

/**
 * Validates that required fields are present for import mode
 * Requirements: 8.1, 8.2, 8.3
 */
export function validateImportModeFields(
  config: any,
  requiredFields: string[],
  resourceType: string
): ValidationError[] {
  const errors: ValidationError[] = [];

  requiredFields.forEach(field => {
    const value = getNestedValue(config, field);
    if (value === undefined || value === null || value === '') {
      errors.push({
        field,
        message: `${field} is required when importing existing ${resourceType}`,
        value,
      });
    }
  });

  return errors;
}

/**
 * Helper function to get nested object values using dot notation
 * Requirements: 8.1, 8.2, 8.3
 */
export function getNestedValue(obj: any, path: string): any {
  return path.split('.').reduce((current, key) => {
    return current && current[key] !== undefined ? current[key] : undefined;
  }, obj);
}

// ============================================================================
// RESOURCE NAMING UTILITIES
// ============================================================================

/**
 * Creates a standardized resource name based on configuration
 * Requirements: 8.1, 8.2, 8.3
 */
export function createResourceName(
  config: BatchStackConfig,
  resourceType: string,
  suffix?: string
): string {
  const parts = [config.projectKey, config.envName, resourceType];
  if (suffix) {
    parts.push(suffix);
  }
  return parts.join('-');
}

/**
 * Creates a standardized stack name
 * Requirements: 8.1, 8.2, 8.3
 */
export function createStackName(config: BatchStackConfig): string {
  return createResourceName(config, 'batch');
}

// ============================================================================
// FARGATE CPU/MEMORY VALIDATION UTILITIES
// ============================================================================

/**
 * Valid memory ranges for Fargate CPU values
 */
export interface MemoryRange {
  min: number;
  max: number;
}

/**
 * Gets valid memory ranges for a given Fargate CPU value
 * Requirements: 8.1, 8.2, 8.3
 */
export function getValidMemoryRangeForCpu(cpu: number): MemoryRange {
  switch (cpu) {
    case 256:
      return { min: 512, max: 2048 };
    case 512:
      return { min: 1024, max: 4096 };
    case 1024:
      return { min: 2048, max: 8192 };
    case 2048:
      return { min: 4096, max: 16384 };
    case 4096:
      return { min: 8192, max: 30720 };
    default:
      throw new Error(`Invalid CPU value: ${cpu}. Valid values are: 256, 512, 1024, 2048, 4096`);
  }
}

/**
 * Validates if a memory value is compatible with a CPU value for Fargate
 * Requirements: 8.1, 8.2, 8.3
 */
export function isValidMemoryForCpu(cpu: number, memory: number): boolean {
  try {
    const range = getValidMemoryRangeForCpu(cpu);
    return memory >= range.min && memory <= range.max;
  } catch {
    return false;
  }
}

// ============================================================================
// ENVIRONMENT AND CONTEXT UTILITIES
// ============================================================================

/**
 * Resolves the environment name from CDK context or defaults
 * Requirements: 8.1, 8.2, 8.3
 */
export function resolveEnvironmentName(app: cdk.App, defaultEnv: string = 'dev'): string {
  return app.node.tryGetContext('env') || defaultEnv;
}

/**
 * Creates environment-specific configuration file path
 * Requirements: 8.1, 8.2, 8.3
 */
export function getConfigFilePath(envName: string): string {
  return `config/${envName}.json`;
}

/**
 * Validates that the configuration matches the expected environment
 * Requirements: 8.1, 8.2, 8.3
 */
export function validateEnvironmentConsistency(
  config: BatchStackConfig,
  expectedEnv: string
): ValidationError[] {
  const errors: ValidationError[] = [];

  if (config.envName !== expectedEnv) {
    errors.push({
      field: 'envName',
      message: `Configuration envName '${config.envName}' does not match expected environment '${expectedEnv}'`,
      value: config.envName,
    });
  }

  return errors;
}
