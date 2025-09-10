import * as cdk from 'aws-cdk-lib';
import * as batch from 'aws-cdk-lib/aws-batch';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { BatchStackConfig } from '../types';
import {
  applyCustomTags,
  createResourceName,
  importOrCreate,
  parseArn,
  isValidBatchComputeEnvironmentArn,
  isValidBatchJobQueueArn,
} from '../shared';

/**
 * Properties for the Batch construct
 */
export interface BatchConstructProps {
  /** Configuration for the batch stack */
  config: BatchStackConfig;
  /** ECR repository URI for job definitions */
  ecrRepositoryUri: string;
}

/**
 * Outputs from the Batch construct
 */
export interface BatchConstructOutputs {
  /** Batch compute environment instance */
  computeEnvironment: batch.IComputeEnvironment;
  /** Batch job queue instance */
  jobQueue: batch.IJobQueue;
  /** Batch job definition instance */
  jobDefinition: batch.IJobDefinition;
  /** Job execution role */
  jobExecutionRole: iam.IRole;
  /** Job role for runtime permissions */
  jobRole: iam.IRole;
  /** CloudWatch log group for job logs */
  logGroup: logs.ILogGroup;
}

/**
 * Batch construct that handles AWS Batch infrastructure including compute environments,
 * job queues, and job definitions with proper IAM roles and logging configuration.
 *
 * This construct supports:
 * 1. Create mode: Creates new Batch resources with FARGATE/FARGATE_SPOT support
 * 2. Import mode: Imports existing Batch resources using their ARNs
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6
 */
export class BatchConstruct extends Construct {
  /** Batch compute environment instance */
  public readonly computeEnvironment: batch.IComputeEnvironment;

  /** Batch job queue instance */
  public readonly jobQueue: batch.IJobQueue;

  /** Batch job definition instance */
  public readonly jobDefinition: batch.IJobDefinition;

  /** Job execution role for ECS task execution */
  public readonly jobExecutionRole: iam.IRole;

  /** Job role for runtime permissions */
  public readonly jobRole: iam.IRole;

  /** CloudWatch log group for job logs */
  public readonly logGroup: logs.ILogGroup;

  constructor(scope: Construct, id: string, props: BatchConstructProps) {
    super(scope, id);

    const { config, ecrRepositoryUri } = props;

    // Validate Batch configuration
    this.validateBatchConfiguration(config);

    // Create IAM roles first (needed for job definition)
    const roles = this.createIamRoles(config);
    this.jobExecutionRole = roles.executionRole;
    this.jobRole = roles.jobRole;

    // Create CloudWatch log group
    this.logGroup = this.createLogGroup(config);

    // Create or import compute environment
    this.computeEnvironment = this.createOrImportComputeEnvironment(config);

    // Create or import job queue
    this.jobQueue = this.createOrImportJobQueue(config);

    // Create job definition (always created, not imported)
    this.jobDefinition = this.createJobDefinition(config, ecrRepositoryUri);

    // Apply tags to the construct
    applyCustomTags(this, config, {
      Component: 'Batch',
      Purpose: 'Job Processing',
    });
  }

  /**
   * Validates Batch configuration before processing
   * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6
   */
  private validateBatchConfiguration(config: BatchStackConfig): void {
    const { batch } = config;

    // Validate compute environment configuration
    if (batch.compute.create) {
      this.validateCreateComputeEnvironmentConfig(batch.compute);
    } else {
      this.validateImportComputeEnvironmentConfig(batch.compute, config);
    }

    // Validate job queue configuration
    if (batch.jobQueue.create) {
      this.validateCreateJobQueueConfig(batch.jobQueue);
    } else {
      this.validateImportJobQueueConfig(batch.jobQueue, config);
    }

    // Validate job definition configuration
    this.validateJobDefinitionConfig(batch.jobDefinition);
  }

  /**
   * Validates compute environment configuration for create mode
   * Requirements: 4.1, 4.2
   */
  private validateCreateComputeEnvironmentConfig(
    compute: BatchStackConfig['batch']['compute']
  ): void {
    if (!['FARGATE', 'FARGATE_SPOT'].includes(compute.type)) {
      throw new Error(
        `Invalid compute environment type '${compute.type}'. Must be 'FARGATE' or 'FARGATE_SPOT'`
      );
    }

    if (!compute.maxvCpus || compute.maxvCpus <= 0) {
      throw new Error('maxvCpus must be a positive number');
    }

    if (!compute.vpcId || typeof compute.vpcId !== 'string') {
      throw new Error('vpcId is required for creating compute environment');
    }

    if (!Array.isArray(compute.subnetIds) || compute.subnetIds.length === 0) {
      throw new Error('subnetIds must be a non-empty array');
    }

    if (!Array.isArray(compute.securityGroupIds) || compute.securityGroupIds.length === 0) {
      throw new Error('securityGroupIds must be a non-empty array');
    }
  }

  /**
   * Validates compute environment configuration for import mode
   * Requirements: 4.3
   */
  private validateImportComputeEnvironmentConfig(
    compute: BatchStackConfig['batch']['compute'],
    config: BatchStackConfig
  ): void {
    if (!compute.existingArn || typeof compute.existingArn !== 'string') {
      throw new Error('existingArn is required when importing compute environment');
    }

    if (!isValidBatchComputeEnvironmentArn(compute.existingArn)) {
      throw new Error(
        `Invalid Batch compute environment ARN format: ${compute.existingArn}. ` +
          'Expected format: arn:aws:batch:region:account:compute-environment/name'
      );
    }

    // Validate ARN matches current account and region
    try {
      const parsedArn = parseArn(compute.existingArn);
      if (parsedArn.accountId !== config.account) {
        throw new Error(
          `Compute environment ARN account ID '${parsedArn.accountId}' does not match ` +
            `configured account '${config.account}'`
        );
      }
      if (parsedArn.region !== config.region) {
        throw new Error(
          `Compute environment ARN region '${parsedArn.region}' does not match ` +
            `configured region '${config.region}'`
        );
      }
    } catch (error) {
      throw new Error(`Failed to validate compute environment ARN: ${error}`);
    }
  }

  /**
   * Validates job queue configuration for create mode
   * Requirements: 4.4, 4.5
   */
  private validateCreateJobQueueConfig(jobQueue: BatchStackConfig['batch']['jobQueue']): void {
    if (typeof jobQueue.priority !== 'number' || jobQueue.priority < 0) {
      throw new Error('priority must be a non-negative number');
    }
  }

  /**
   * Validates job queue configuration for import mode
   * Requirements: 4.6
   */
  private validateImportJobQueueConfig(
    jobQueue: BatchStackConfig['batch']['jobQueue'],
    config: BatchStackConfig
  ): void {
    if (!jobQueue.existingArn || typeof jobQueue.existingArn !== 'string') {
      throw new Error('existingArn is required when importing job queue');
    }

    if (!isValidBatchJobQueueArn(jobQueue.existingArn)) {
      throw new Error(
        `Invalid Batch job queue ARN format: ${jobQueue.existingArn}. ` +
          'Expected format: arn:aws:batch:region:account:job-queue/name'
      );
    }

    // Validate ARN matches current account and region
    try {
      const parsedArn = parseArn(jobQueue.existingArn);
      if (parsedArn.accountId !== config.account) {
        throw new Error(
          `Job queue ARN account ID '${parsedArn.accountId}' does not match ` +
            `configured account '${config.account}'`
        );
      }
      if (parsedArn.region !== config.region) {
        throw new Error(
          `Job queue ARN region '${parsedArn.region}' does not match ` +
            `configured region '${config.region}'`
        );
      }
    } catch (error) {
      throw new Error(`Failed to validate job queue ARN: ${error}`);
    }
  }

  /**
   * Validates job definition configuration
   * Requirements: 5.1, 5.2, 5.3
   */
  private validateJobDefinitionConfig(
    jobDefinition: BatchStackConfig['batch']['jobDefinition']
  ): void {
    if (!jobDefinition.name || typeof jobDefinition.name !== 'string') {
      throw new Error('Job definition name is required');
    }

    const validCpuValues = [256, 512, 1024, 2048, 4096];
    if (!validCpuValues.includes(jobDefinition.cpu)) {
      throw new Error(
        `Invalid CPU value '${jobDefinition.cpu}'. Valid values are: ${validCpuValues.join(', ')}`
      );
    }

    if (!jobDefinition.memory || jobDefinition.memory <= 0) {
      throw new Error('Memory must be a positive number');
    }

    // Validate CPU/Memory combinations for Fargate
    this.validateFargateCpuMemoryCombination(jobDefinition.cpu, jobDefinition.memory);

    if (!Array.isArray(jobDefinition.command) || jobDefinition.command.length === 0) {
      throw new Error('Command must be a non-empty array');
    }

    if (typeof jobDefinition.environment !== 'object' || jobDefinition.environment === null) {
      throw new Error('Environment must be an object');
    }
  }

  /**
   * Validates Fargate CPU/Memory combinations
   * Requirements: 5.1, 5.2
   */
  private validateFargateCpuMemoryCombination(cpu: number, memory: number): void {
    const validCombinations: Record<number, { min: number; max: number }> = {
      256: { min: 512, max: 2048 },
      512: { min: 1024, max: 4096 },
      1024: { min: 2048, max: 8192 },
      2048: { min: 4096, max: 16384 },
      4096: { min: 8192, max: 30720 },
    };

    const range = validCombinations[cpu];
    if (!range) {
      throw new Error(`Invalid CPU value: ${cpu}`);
    }

    if (memory < range.min || memory > range.max) {
      throw new Error(
        `For CPU ${cpu}, memory must be between ${range.min} and ${range.max} MiB. Got: ${memory}`
      );
    }
  }
  /**
   * Creates IAM roles for job execution and runtime
   * Requirements: 5.4, 5.5, 5.6
   */
  private createIamRoles(config: BatchStackConfig): {
    executionRole: iam.IRole;
    jobRole: iam.IRole;
  } {
    // Create job execution role (used by ECS to start the task)
    const executionRole = new iam.Role(this, 'JobExecutionRole', {
      roleName: createResourceName(config, 'batch-execution-role'),
      assumedBy: new iam.ServicePrincipal('ecs-tasks.amazonaws.com'),
      description: 'Execution role for AWS Batch jobs',
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AmazonECSTaskExecutionRolePolicy'),
      ],
    });

    // Add ECR permissions to execution role
    executionRole.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: [
          'ecr:GetAuthorizationToken',
          'ecr:BatchCheckLayerAvailability',
          'ecr:GetDownloadUrlForLayer',
          'ecr:BatchGetImage',
        ],
        resources: ['*'], // ECR permissions require wildcard for GetAuthorizationToken
      })
    );

    // Create job role (used by the running container)
    const jobRole = new iam.Role(this, 'JobRole', {
      roleName: createResourceName(config, 'batch-job-role'),
      assumedBy: new iam.ServicePrincipal('ecs-tasks.amazonaws.com'),
      description: 'Runtime role for AWS Batch job containers',
    });

    // Add basic CloudWatch Logs permissions to job role
    jobRole.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['logs:CreateLogStream', 'logs:PutLogEvents'],
        resources: [`arn:aws:logs:${config.region}:${config.account}:log-group:/aws/batch/*`],
      })
    );

    // Apply tags to roles
    applyCustomTags(executionRole, config, {
      ResourceType: 'IAM Role',
      Purpose: 'Batch Job Execution',
    });

    applyCustomTags(jobRole, config, {
      ResourceType: 'IAM Role',
      Purpose: 'Batch Job Runtime',
    });

    return { executionRole, jobRole };
  }

  /**
   * Creates CloudWatch log group for job logs
   * Requirements: 5.3, 5.4
   */
  private createLogGroup(config: BatchStackConfig): logs.ILogGroup {
    const logGroupName = `/aws/batch/${createResourceName(config, 'jobs')}`;

    const logGroup = new logs.LogGroup(this, 'JobLogGroup', {
      logGroupName,
      retention: logs.RetentionDays.ONE_MONTH, // Configurable retention
      removalPolicy: cdk.RemovalPolicy.RETAIN, // Retain logs for compliance
    });

    // Apply tags to log group
    applyCustomTags(logGroup, config, {
      ResourceType: 'CloudWatch Log Group',
      Purpose: 'Batch Job Logs',
    });

    return logGroup;
  }

  /**
   * Creates or imports compute environment based on configuration
   * Requirements: 4.1, 4.2, 4.3
   */
  private createOrImportComputeEnvironment(config: BatchStackConfig): batch.IComputeEnvironment {
    return importOrCreate({
      create: config.batch.compute.create,
      createFn: () => this.createNewComputeEnvironment(config),
      importFn: () => this.importExistingComputeEnvironment(config),
      resourceType: 'Batch Compute Environment',
    });
  }

  /**
   * Creates a new Batch compute environment with FARGATE support
   * Requirements: 4.1, 4.2
   */
  private createNewComputeEnvironment(config: BatchStackConfig): batch.IComputeEnvironment {
    const { compute } = config.batch;

    // Import VPC and subnets
    const vpc = ec2.Vpc.fromLookup(this, 'Vpc', {
      vpcId: compute.vpcId,
    });

    const subnets = compute.subnetIds.map((subnetId, index) =>
      ec2.Subnet.fromSubnetId(this, `Subnet${index}`, subnetId)
    );

    // Import security groups
    const securityGroups = compute.securityGroupIds.map((sgId, index) =>
      ec2.SecurityGroup.fromSecurityGroupId(this, `SecurityGroup${index}`, sgId)
    );

    // Create Fargate compute environment (both FARGATE and FARGATE_SPOT use the same class)
    const computeEnvironment = new batch.FargateComputeEnvironment(this, 'ComputeEnvironment', {
      computeEnvironmentName: createResourceName(config, 'compute-env'),
      maxvCpus: compute.maxvCpus,
      vpc,
      vpcSubnets: { subnets },
      securityGroups,
      spot: compute.type === 'FARGATE_SPOT',
    });

    // Apply tags to compute environment
    applyCustomTags(computeEnvironment, config, {
      ResourceType: 'Batch Compute Environment',
      ComputeType: compute.type,
    });

    return computeEnvironment;
  }

  /**
   * Imports an existing Batch compute environment
   * Requirements: 4.3
   */
  private importExistingComputeEnvironment(config: BatchStackConfig): batch.IComputeEnvironment {
    const { compute } = config.batch;

    if (!compute.existingArn) {
      throw new Error('Existing compute environment ARN is required for import');
    }

    try {
      // Import the existing compute environment
      const computeEnvironment = batch.FargateComputeEnvironment.fromFargateComputeEnvironmentArn(
        this,
        'ImportedComputeEnvironment',
        compute.existingArn
      );

      return computeEnvironment;
    } catch (error) {
      throw new Error(
        `Failed to import compute environment from ARN '${compute.existingArn}': ${error}`
      );
    }
  }

  /**
   * Creates or imports job queue based on configuration
   * Requirements: 4.4, 4.5, 4.6
   */
  private createOrImportJobQueue(config: BatchStackConfig): batch.IJobQueue {
    return importOrCreate({
      create: config.batch.jobQueue.create,
      createFn: () => this.createNewJobQueue(config),
      importFn: () => this.importExistingJobQueue(config),
      resourceType: 'Batch Job Queue',
    });
  }

  /**
   * Creates a new Batch job queue
   * Requirements: 4.4, 4.5
   */
  private createNewJobQueue(config: BatchStackConfig): batch.IJobQueue {
    const { jobQueue } = config.batch;

    const queue = new batch.JobQueue(this, 'JobQueue', {
      jobQueueName: createResourceName(config, 'job-queue'),
      priority: jobQueue.priority,
      computeEnvironments: [
        {
          computeEnvironment: this.computeEnvironment,
          order: 1,
        },
      ],
    });

    // Apply tags to job queue
    applyCustomTags(queue, config, {
      ResourceType: 'Batch Job Queue',
      Priority: jobQueue.priority.toString(),
    });

    return queue;
  }

  /**
   * Imports an existing Batch job queue
   * Requirements: 4.6
   */
  private importExistingJobQueue(config: BatchStackConfig): batch.IJobQueue {
    const { jobQueue } = config.batch;

    if (!jobQueue.existingArn) {
      throw new Error('Existing job queue ARN is required for import');
    }

    try {
      // Import the existing job queue
      const queue = batch.JobQueue.fromJobQueueArn(this, 'ImportedJobQueue', jobQueue.existingArn);

      return queue;
    } catch (error) {
      throw new Error(`Failed to import job queue from ARN '${jobQueue.existingArn}': ${error}`);
    }
  }

  /**
   * Creates job definition with proper container configuration
   * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6
   */
  private createJobDefinition(
    config: BatchStackConfig,
    ecrRepositoryUri: string
  ): batch.IJobDefinition {
    const { jobDefinition } = config.batch;

    // Convert environment variables to the format expected by CDK
    const environmentVariables: Record<string, string> = {};
    Object.entries(jobDefinition.environment).forEach(([key, value]) => {
      // Skip keys that start with underscore (configuration comments)
      if (!key.startsWith('_')) {
        environmentVariables[key] = String(value);
      }
    });

    // Create Fargate container definition
    const container = new batch.EcsFargateContainerDefinition(this, 'JobContainer', {
      image: ecs.ContainerImage.fromRegistry(ecrRepositoryUri),
      cpu: jobDefinition.cpu,
      memory: cdk.Size.mebibytes(jobDefinition.memory),
      command: jobDefinition.command,
      environment: environmentVariables,
      executionRole: this.jobExecutionRole,
      jobRole: this.jobRole,
      logging: ecs.LogDriver.awsLogs({
        logGroup: this.logGroup,
        streamPrefix: 'batch-job',
      }),
    });

    // Create ECS job definition for Fargate
    const jobDef = new batch.EcsJobDefinition(this, 'JobDefinition', {
      jobDefinitionName: createResourceName(config, jobDefinition.name),
      container,
      retryAttempts: 1, // Default retry attempts
      timeout: cdk.Duration.hours(1), // Default timeout
    });

    // Apply tags to job definition
    applyCustomTags(jobDef, config, {
      ResourceType: 'Batch Job Definition',
      Platform: 'Fargate',
      CPU: jobDefinition.cpu.toString(),
      Memory: jobDefinition.memory.toString(),
    });

    return jobDef;
  }

  /**
   * Gets the outputs from this construct
   * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6
   */
  public getOutputs(): BatchConstructOutputs {
    return {
      computeEnvironment: this.computeEnvironment,
      jobQueue: this.jobQueue,
      jobDefinition: this.jobDefinition,
      jobExecutionRole: this.jobExecutionRole,
      jobRole: this.jobRole,
      logGroup: this.logGroup,
    };
  }
}
