import * as events from 'aws-cdk-lib/aws-events';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as batch from 'aws-cdk-lib/aws-batch';
import { Construct } from 'constructs';
import { BatchStackConfig } from '../types';
import { applyCustomTags, createResourceName } from '../shared';

/**
 * Properties for the Scheduler construct
 */
export interface SchedulerConstructProps {
  /** Configuration for the batch stack */
  config: BatchStackConfig;
  /** Batch job queue for scheduled jobs */
  jobQueue: batch.IJobQueue;
  /** Batch job definition for scheduled jobs */
  jobDefinition: batch.IJobDefinition;
}

/**
 * Outputs from the Scheduler construct
 */
export interface SchedulerConstructOutputs {
  /** EventBridge rule for job scheduling */
  eventRule?: events.IRule;
  /** IAM role for EventBridge to submit batch jobs */
  eventRole?: iam.IRole;
}

/**
 * Scheduler construct that handles EventBridge-based job scheduling for AWS Batch.
 *
 * This construct supports:
 * 1. Optional creation based on scheduler.enabled configuration
 * 2. EventBridge Rule with configurable schedule expressions (cron/rate)
 * 3. Batch Job target with proper job parameters and retry configuration
 * 4. IAM role with least-privilege permissions scoped to specific resources
 *
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5
 */
export class SchedulerConstruct extends Construct {
  /** EventBridge rule for job scheduling (undefined if scheduler disabled) */
  public readonly eventRule?: events.IRule;

  /** IAM role for EventBridge to submit batch jobs (undefined if scheduler disabled) */
  public readonly eventRole?: iam.IRole;

  constructor(scope: Construct, id: string, props: SchedulerConstructProps) {
    super(scope, id);

    const { config, jobQueue, jobDefinition } = props;

    // Validate scheduler configuration
    this.validateSchedulerConfiguration(config);

    // Only create scheduler resources if enabled
    if (config.scheduler.enabled) {
      // Create IAM role for EventBridge
      this.eventRole = this.createEventBridgeRole(config, jobQueue, jobDefinition);

      // Create EventBridge rule with Batch target
      this.eventRule = this.createEventBridgeRule(config, jobQueue, jobDefinition, this.eventRole);

      // Apply tags to the construct
      applyCustomTags(this, config, {
        Component: 'Scheduler',
        Purpose: 'Batch Job Scheduling',
        ScheduleExpression: config.scheduler.scheduleExpression || 'N/A',
      });
    }
  }

  /**
   * Validates scheduler configuration before processing
   * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5
   */
  private validateSchedulerConfiguration(config: BatchStackConfig): void {
    const { scheduler } = config;

    if (typeof scheduler.enabled !== 'boolean') {
      throw new Error('scheduler.enabled must be a boolean value');
    }

    // Only validate other fields if scheduler is enabled
    if (scheduler.enabled) {
      if (!scheduler.scheduleExpression || typeof scheduler.scheduleExpression !== 'string') {
        throw new Error('scheduler.scheduleExpression is required when scheduler.enabled is true');
      }

      if (!scheduler.jobName || typeof scheduler.jobName !== 'string') {
        throw new Error('scheduler.jobName is required when scheduler.enabled is true');
      }

      // Validate schedule expression format
      this.validateScheduleExpression(scheduler.scheduleExpression);

      // Validate retry attempts if provided
      if (scheduler.retryAttempts !== undefined) {
        if (
          typeof scheduler.retryAttempts !== 'number' ||
          scheduler.retryAttempts < 0 ||
          scheduler.retryAttempts > 10
        ) {
          throw new Error('scheduler.retryAttempts must be a number between 0 and 10');
        }
      }
    }
  }

  /**
   * Validates EventBridge schedule expression format
   * Requirements: 6.2
   */
  private validateScheduleExpression(expression: string): void {
    // Basic validation for rate and cron expressions
    const ratePattern = /^rate\(\s*\d+\s+(minute|minutes|hour|hours|day|days)\s*\)$/;
    const cronPattern = /^cron\(\s*[^\s]+\s+[^\s]+\s+[^\s]+\s+[^\s]+\s+[^\s]+\s+[^\s]+\s*\)$/;

    if (!ratePattern.test(expression) && !cronPattern.test(expression)) {
      throw new Error(
        `Invalid schedule expression format: '${expression}'. ` +
          'Must be either rate(value unit) or cron(fields) format. ' +
          'Examples: "rate(5 minutes)", "rate(1 hour)", "cron(0 12 * * ? *)"'
      );
    }
  }

  /**
   * Creates IAM role for EventBridge with least-privilege permissions
   * Requirements: 6.4, 6.5
   */
  private createEventBridgeRole(
    config: BatchStackConfig,
    jobQueue: batch.IJobQueue,
    jobDefinition: batch.IJobDefinition
  ): iam.IRole {
    // Create IAM role for EventBridge service
    const role = new iam.Role(this, 'EventBridgeRole', {
      roleName: createResourceName(config, 'eventbridge-scheduler-role'),
      assumedBy: new iam.ServicePrincipal('events.amazonaws.com'),
      description: 'IAM role for EventBridge to submit AWS Batch jobs',
    });

    // Add least-privilege policy for batch:SubmitJob scoped to specific resources
    role.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['batch:SubmitJob'],
        resources: [jobQueue.jobQueueArn, jobDefinition.jobDefinitionArn],
      })
    );

    // Add permission to describe job queues and job definitions (required for validation)
    role.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['batch:DescribeJobQueues', 'batch:DescribeJobDefinitions'],
        resources: [jobQueue.jobQueueArn, jobDefinition.jobDefinitionArn],
      })
    );

    // Apply tags to the role
    applyCustomTags(role, config, {
      ResourceType: 'IAM Role',
      Purpose: 'EventBridge Batch Scheduler',
    });

    return role;
  }

  /**
   * Creates EventBridge rule with Batch job target
   * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5
   */
  private createEventBridgeRule(
    config: BatchStackConfig,
    jobQueue: batch.IJobQueue,
    jobDefinition: batch.IJobDefinition,
    eventRole: iam.IRole
  ): events.IRule {
    const { scheduler } = config;

    // Create EventBridge rule with schedule expression
    const rule = new events.Rule(this, 'ScheduleRule', {
      ruleName: createResourceName(config, 'batch-scheduler'),
      description: `Scheduled execution of batch job: ${scheduler.jobName}`,
      schedule: events.Schedule.expression(scheduler.scheduleExpression!),
      enabled: true,
    });

    // Create custom Batch target with proper IAM role configuration
    const batchTarget = this.createBatchTarget(config, jobQueue, jobDefinition, eventRole);

    // Add the Batch target to the rule
    rule.addTarget(batchTarget);

    // Apply tags to the rule
    applyCustomTags(rule, config, {
      ResourceType: 'EventBridge Rule',
      Purpose: 'Batch Job Scheduling',
      ScheduleType: this.getScheduleType(scheduler.scheduleExpression!),
    });

    return rule;
  }

  /**
   * Creates a custom Batch target with proper IAM role configuration
   * Requirements: 6.3, 6.4, 6.5
   */
  private createBatchTarget(
    config: BatchStackConfig,
    jobQueue: batch.IJobQueue,
    jobDefinition: batch.IJobDefinition,
    eventRole: iam.IRole
  ): events.IRuleTarget {
    const { scheduler } = config;

    // Create a custom target that implements IRuleTarget
    return {
      bind: (): events.RuleTargetConfig => {
        return {
          arn: jobQueue.jobQueueArn,
          role: eventRole,
          batchParameters: {
            jobDefinition: jobDefinition.jobDefinitionArn,
            jobName: this.generateJobName(config),
            retryStrategy: {
              attempts: scheduler.retryAttempts || 1,
            },
          },
        };
      },
    };
  }

  /**
   * Generates a unique job name for scheduled jobs
   * Requirements: 6.3
   */
  private generateJobName(config: BatchStackConfig): string {
    const { scheduler } = config;
    const timestamp = '${aws.events.event.ingestion-time}'; // EventBridge variable for timestamp
    return `${scheduler.jobName}-${timestamp}`;
  }

  /**
   * Determines the schedule type from the expression for tagging
   * Requirements: 6.2
   */
  private getScheduleType(expression: string): string {
    if (expression.startsWith('rate(')) {
      return 'Rate';
    } else if (expression.startsWith('cron(')) {
      return 'Cron';
    }
    return 'Unknown';
  }

  /**
   * Gets the outputs from this construct
   * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5
   */
  public getOutputs(): SchedulerConstructOutputs {
    return {
      eventRule: this.eventRule,
      eventRole: this.eventRole,
    };
  }

  /**
   * Checks if the scheduler is enabled
   * Requirements: 6.1
   */
  public isEnabled(): boolean {
    return this.eventRule !== undefined && this.eventRole !== undefined;
  }
}
