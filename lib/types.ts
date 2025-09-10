import * as cdk from 'aws-cdk-lib';

/**
 * Configuration interface for the BatchStack
 */
export interface BatchStackConfig {
  /** Unique project identifier used in resource naming */
  projectKey: string;
  /** Environment name (dev, staging, prod, etc.) */
  envName: string;
  /** AWS Account ID where resources will be deployed */
  account: string;
  /** AWS Region for resource deployment */
  region: string;

  /** ECR repository configuration */
  ecr: {
    /** Whether to create a new ECR repository or import existing one */
    create: boolean;
    /** Name for new ECR repository (required if create=true) */
    repoName?: string;
    /** ARN of existing ECR repository (required if create=false) */
    existingArn?: string;
  };

  /** AWS Batch infrastructure configuration */
  batch: {
    /** Compute environment configuration */
    compute: {
      /** Whether to create new compute environment or import existing one */
      create: boolean;
      /** Compute environment type */
      type: 'FARGATE' | 'FARGATE_SPOT';
      /** Maximum vCPUs for the compute environment */
      maxvCpus: number;
      /** VPC ID for compute environment */
      vpcId: string;
      /** Subnet IDs for compute environment (should be private subnets) */
      subnetIds: string[];
      /** Security group IDs for compute environment */
      securityGroupIds: string[];
      /** ARN of existing compute environment (required if create=false) */
      existingArn?: string;
    };
    /** Job queue configuration */
    jobQueue: {
      /** Whether to create new job queue or import existing one */
      create: boolean;
      /** Priority for the job queue (higher numbers = higher priority) */
      priority: number;
      /** ARN of existing job queue (required if create=false) */
      existingArn?: string;
    };
    /** Job definition configuration */
    jobDefinition: {
      /** Name for the job definition */
      name: string;
      /** CPU units (256, 512, 1024, 2048, 4096) */
      cpu: number;
      /** Memory in MiB (must be compatible with CPU) */
      memory: number;
      /** Command array to execute in the container */
      command: string[];
      /** Environment variables for the job */
      environment: Record<string, string>;
    };
  };

  /** EventBridge scheduler configuration */
  scheduler: {
    /** Whether to enable scheduled job execution */
    enabled: boolean;
    /** Cron or rate expression for scheduling (required if enabled=true) */
    scheduleExpression?: string;
    /** Name for scheduled job instances (required if enabled=true) */
    jobName?: string;
    /** Number of retry attempts for failed jobs */
    retryAttempts?: number;
  };

  /** Notification and monitoring configuration */
  notifications: {
    /** Email addresses for failure notifications */
    emails: string[];
    /** CloudWatch alarm evaluation period in minutes */
    alarmPeriodMinutes: number;
    /** Threshold for failed jobs alarm */
    failedJobsThreshold: number;
    /** Number of evaluation periods for alarm */
    evaluationPeriods?: number;
  };
}

/**
 * Validation error details
 */
export interface ValidationError {
  field: string;
  message: string;
  value?: any;
}

/**
 * Configuration validation result
 */
export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
}

/**
 * Stack properties extending CDK StackProps
 */
export interface BatchStackProps extends cdk.StackProps {
  config: BatchStackConfig;
}

/**
 * Validates the BatchStack configuration
 */
export function validateConfig(config: any): ValidationResult {
  const errors: ValidationError[] = [];

  // Validate required top-level fields
  if (!config.projectKey || typeof config.projectKey !== 'string') {
    errors.push({
      field: 'projectKey',
      message: 'projectKey is required and must be a non-empty string',
      value: config.projectKey,
    });
  }

  if (!config.envName || typeof config.envName !== 'string') {
    errors.push({
      field: 'envName',
      message: 'envName is required and must be a non-empty string',
      value: config.envName,
    });
  }

  if (!config.account || typeof config.account !== 'string' || !/^\d{12}$/.test(config.account)) {
    errors.push({
      field: 'account',
      message: 'account is required and must be a 12-digit AWS account ID',
      value: config.account,
    });
  }

  if (!config.region || typeof config.region !== 'string') {
    errors.push({
      field: 'region',
      message: 'region is required and must be a valid AWS region',
      value: config.region,
    });
  }

  // Validate ECR configuration
  if (!config.ecr || typeof config.ecr !== 'object') {
    errors.push({
      field: 'ecr',
      message: 'ecr configuration is required',
      value: config.ecr,
    });
  } else {
    validateEcrConfig(config.ecr, errors);
  }

  // Validate Batch configuration
  if (!config.batch || typeof config.batch !== 'object') {
    errors.push({
      field: 'batch',
      message: 'batch configuration is required',
      value: config.batch,
    });
  } else {
    validateBatchConfig(config.batch, errors);
  }

  // Validate scheduler configuration
  if (!config.scheduler || typeof config.scheduler !== 'object') {
    errors.push({
      field: 'scheduler',
      message: 'scheduler configuration is required',
      value: config.scheduler,
    });
  } else {
    validateSchedulerConfig(config.scheduler, errors);
  }

  // Validate notifications configuration
  if (!config.notifications || typeof config.notifications !== 'object') {
    errors.push({
      field: 'notifications',
      message: 'notifications configuration is required',
      value: config.notifications,
    });
  } else {
    validateNotificationsConfig(config.notifications, errors);
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * Validates ECR configuration
 */
function validateEcrConfig(ecr: any, errors: ValidationError[]): void {
  if (typeof ecr.create !== 'boolean') {
    errors.push({
      field: 'ecr.create',
      message: 'ecr.create must be a boolean',
      value: ecr.create,
    });
  }

  if (ecr.create) {
    if (!ecr.repoName || typeof ecr.repoName !== 'string') {
      errors.push({
        field: 'ecr.repoName',
        message: 'ecr.repoName is required when ecr.create is true',
        value: ecr.repoName,
      });
    }
  } else {
    if (!ecr.existingArn || typeof ecr.existingArn !== 'string') {
      errors.push({
        field: 'ecr.existingArn',
        message: 'ecr.existingArn is required when ecr.create is false',
        value: ecr.existingArn,
      });
    } else if (!isValidEcrArn(ecr.existingArn)) {
      errors.push({
        field: 'ecr.existingArn',
        message: 'ecr.existingArn must be a valid ECR repository ARN',
        value: ecr.existingArn,
      });
    }
  }
}

/**
 * Validates Batch configuration
 */
function validateBatchConfig(batch: any, errors: ValidationError[]): void {
  // Validate compute environment
  if (!batch.compute || typeof batch.compute !== 'object') {
    errors.push({
      field: 'batch.compute',
      message: 'batch.compute configuration is required',
      value: batch.compute,
    });
  } else {
    validateComputeConfig(batch.compute, errors);
  }

  // Validate job queue
  if (!batch.jobQueue || typeof batch.jobQueue !== 'object') {
    errors.push({
      field: 'batch.jobQueue',
      message: 'batch.jobQueue configuration is required',
      value: batch.jobQueue,
    });
  } else {
    validateJobQueueConfig(batch.jobQueue, errors);
  }

  // Validate job definition
  if (!batch.jobDefinition || typeof batch.jobDefinition !== 'object') {
    errors.push({
      field: 'batch.jobDefinition',
      message: 'batch.jobDefinition configuration is required',
      value: batch.jobDefinition,
    });
  } else {
    validateJobDefinitionConfig(batch.jobDefinition, errors);
  }
}

/**
 * Validates compute environment configuration
 */
function validateComputeConfig(compute: any, errors: ValidationError[]): void {
  if (typeof compute.create !== 'boolean') {
    errors.push({
      field: 'batch.compute.create',
      message: 'batch.compute.create must be a boolean',
      value: compute.create,
    });
  }

  if (compute.create) {
    if (!['FARGATE', 'FARGATE_SPOT'].includes(compute.type)) {
      errors.push({
        field: 'batch.compute.type',
        message: 'batch.compute.type must be either FARGATE or FARGATE_SPOT',
        value: compute.type,
      });
    }

    if (typeof compute.maxvCpus !== 'number' || compute.maxvCpus <= 0) {
      errors.push({
        field: 'batch.compute.maxvCpus',
        message: 'batch.compute.maxvCpus must be a positive number',
        value: compute.maxvCpus,
      });
    }

    if (!compute.vpcId || typeof compute.vpcId !== 'string') {
      errors.push({
        field: 'batch.compute.vpcId',
        message: 'batch.compute.vpcId is required and must be a string',
        value: compute.vpcId,
      });
    }

    if (!Array.isArray(compute.subnetIds) || compute.subnetIds.length === 0) {
      errors.push({
        field: 'batch.compute.subnetIds',
        message: 'batch.compute.subnetIds must be a non-empty array',
        value: compute.subnetIds,
      });
    }

    if (!Array.isArray(compute.securityGroupIds) || compute.securityGroupIds.length === 0) {
      errors.push({
        field: 'batch.compute.securityGroupIds',
        message: 'batch.compute.securityGroupIds must be a non-empty array',
        value: compute.securityGroupIds,
      });
    }
  } else {
    if (!compute.existingArn || typeof compute.existingArn !== 'string') {
      errors.push({
        field: 'batch.compute.existingArn',
        message: 'batch.compute.existingArn is required when batch.compute.create is false',
        value: compute.existingArn,
      });
    }
  }
}

/**
 * Validates job queue configuration
 */
function validateJobQueueConfig(jobQueue: any, errors: ValidationError[]): void {
  if (typeof jobQueue.create !== 'boolean') {
    errors.push({
      field: 'batch.jobQueue.create',
      message: 'batch.jobQueue.create must be a boolean',
      value: jobQueue.create,
    });
  }

  if (jobQueue.create) {
    if (typeof jobQueue.priority !== 'number' || jobQueue.priority < 0) {
      errors.push({
        field: 'batch.jobQueue.priority',
        message: 'batch.jobQueue.priority must be a non-negative number',
        value: jobQueue.priority,
      });
    }
  } else {
    if (!jobQueue.existingArn || typeof jobQueue.existingArn !== 'string') {
      errors.push({
        field: 'batch.jobQueue.existingArn',
        message: 'batch.jobQueue.existingArn is required when batch.jobQueue.create is false',
        value: jobQueue.existingArn,
      });
    }
  }
}

/**
 * Validates job definition configuration
 */
function validateJobDefinitionConfig(jobDefinition: any, errors: ValidationError[]): void {
  if (!jobDefinition.name || typeof jobDefinition.name !== 'string') {
    errors.push({
      field: 'batch.jobDefinition.name',
      message: 'batch.jobDefinition.name is required and must be a string',
      value: jobDefinition.name,
    });
  }

  const validCpuValues = [256, 512, 1024, 2048, 4096];
  if (!validCpuValues.includes(jobDefinition.cpu)) {
    errors.push({
      field: 'batch.jobDefinition.cpu',
      message: `batch.jobDefinition.cpu must be one of: ${validCpuValues.join(', ')}`,
      value: jobDefinition.cpu,
    });
  }

  if (typeof jobDefinition.memory !== 'number' || jobDefinition.memory <= 0) {
    errors.push({
      field: 'batch.jobDefinition.memory',
      message: 'batch.jobDefinition.memory must be a positive number',
      value: jobDefinition.memory,
    });
  }

  // Validate CPU/Memory combinations for Fargate
  if (validCpuValues.includes(jobDefinition.cpu)) {
    const validMemoryRanges = getValidMemoryForCpu(jobDefinition.cpu);
    if (
      jobDefinition.memory < validMemoryRanges.min ||
      jobDefinition.memory > validMemoryRanges.max
    ) {
      errors.push({
        field: 'batch.jobDefinition.memory',
        message: `For CPU ${jobDefinition.cpu}, memory must be between ${validMemoryRanges.min} and ${validMemoryRanges.max} MiB`,
        value: jobDefinition.memory,
      });
    }
  }

  if (!Array.isArray(jobDefinition.command) || jobDefinition.command.length === 0) {
    errors.push({
      field: 'batch.jobDefinition.command',
      message: 'batch.jobDefinition.command must be a non-empty array',
      value: jobDefinition.command,
    });
  }

  if (typeof jobDefinition.environment !== 'object' || jobDefinition.environment === null) {
    errors.push({
      field: 'batch.jobDefinition.environment',
      message: 'batch.jobDefinition.environment must be an object',
      value: jobDefinition.environment,
    });
  }
}

/**
 * Validates scheduler configuration
 */
function validateSchedulerConfig(scheduler: any, errors: ValidationError[]): void {
  if (typeof scheduler.enabled !== 'boolean') {
    errors.push({
      field: 'scheduler.enabled',
      message: 'scheduler.enabled must be a boolean',
      value: scheduler.enabled,
    });
  }

  if (scheduler.enabled) {
    if (!scheduler.scheduleExpression || typeof scheduler.scheduleExpression !== 'string') {
      errors.push({
        field: 'scheduler.scheduleExpression',
        message: 'scheduler.scheduleExpression is required when scheduler.enabled is true',
        value: scheduler.scheduleExpression,
      });
    }

    if (!scheduler.jobName || typeof scheduler.jobName !== 'string') {
      errors.push({
        field: 'scheduler.jobName',
        message: 'scheduler.jobName is required when scheduler.enabled is true',
        value: scheduler.jobName,
      });
    }

    if (
      scheduler.retryAttempts !== undefined &&
      (typeof scheduler.retryAttempts !== 'number' || scheduler.retryAttempts < 0)
    ) {
      errors.push({
        field: 'scheduler.retryAttempts',
        message: 'scheduler.retryAttempts must be a non-negative number',
        value: scheduler.retryAttempts,
      });
    }
  }
}

/**
 * Validates notifications configuration
 */
function validateNotificationsConfig(notifications: any, errors: ValidationError[]): void {
  if (!Array.isArray(notifications.emails)) {
    errors.push({
      field: 'notifications.emails',
      message: 'notifications.emails must be an array',
      value: notifications.emails,
    });
  } else {
    notifications.emails.forEach((email: any, index: number) => {
      if (typeof email !== 'string' || !isValidEmail(email)) {
        errors.push({
          field: `notifications.emails[${index}]`,
          message: 'Each email must be a valid email address',
          value: email,
        });
      }
    });
  }

  if (
    typeof notifications.alarmPeriodMinutes !== 'number' ||
    notifications.alarmPeriodMinutes <= 0
  ) {
    errors.push({
      field: 'notifications.alarmPeriodMinutes',
      message: 'notifications.alarmPeriodMinutes must be a positive number',
      value: notifications.alarmPeriodMinutes,
    });
  }

  if (
    typeof notifications.failedJobsThreshold !== 'number' ||
    notifications.failedJobsThreshold <= 0
  ) {
    errors.push({
      field: 'notifications.failedJobsThreshold',
      message: 'notifications.failedJobsThreshold must be a positive number',
      value: notifications.failedJobsThreshold,
    });
  }

  if (
    notifications.evaluationPeriods !== undefined &&
    (typeof notifications.evaluationPeriods !== 'number' || notifications.evaluationPeriods <= 0)
  ) {
    errors.push({
      field: 'notifications.evaluationPeriods',
      message: 'notifications.evaluationPeriods must be a positive number',
      value: notifications.evaluationPeriods,
    });
  }
}

/**
 * Helper function to get valid memory ranges for CPU values
 */
function getValidMemoryForCpu(cpu: number): { min: number; max: number } {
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
      return { min: 512, max: 30720 };
  }
}

/**
 * Helper function to validate email addresses
 */
function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Helper function to validate ECR ARN format
 */
function isValidEcrArn(arn: string): boolean {
  const ecrArnRegex = /^arn:aws:ecr:[a-z0-9-]+:\d{12}:repository\/[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
  return ecrArnRegex.test(arn);
}
