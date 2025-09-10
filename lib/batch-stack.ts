import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { AwsSolutionsChecks, NagSuppressions } from 'cdk-nag';
import { BatchStackConfig, BatchStackProps, validateConfig } from './types';
import { EcrConstruct } from './constructs/ecr';
import { BatchConstruct } from './constructs/batch';
import { SchedulerConstruct } from './constructs/scheduler';
import { NotificationsConstruct } from './constructs/notifications';
import { applyCustomTags, createStackName } from './shared';

/**
 * Main AWS Batch CDK Stack that orchestrates all components
 *
 * This stack integrates:
 * - ECR repository (create or import)
 * - AWS Batch infrastructure (compute environment, job queue, job definition)
 * - EventBridge scheduler (optional)
 * - SNS notifications and CloudWatch monitoring
 *
 * Requirements: 8.4, 8.5
 */
export class BatchStack extends cdk.Stack {
  /** ECR construct instance */
  public readonly ecrConstruct: EcrConstruct;

  /** Batch construct instance */
  public readonly batchConstruct: BatchConstruct;

  /** Scheduler construct instance (undefined if disabled) */
  public readonly schedulerConstruct?: SchedulerConstruct;

  /** Notifications construct instance */
  public readonly notificationsConstruct: NotificationsConstruct;

  /** Stack configuration */
  private readonly config: BatchStackConfig;

  constructor(scope: Construct, id: string, props: BatchStackProps) {
    super(scope, id, props);

    const { config } = props;
    this.config = config;

    // Validate configuration before proceeding
    this.validateConfiguration(config);

    // Apply stack-level tags
    this.applyStackTags(config);

    // Create ECR construct (create or import repository)
    this.ecrConstruct = new EcrConstruct(this, 'Ecr', {
      config,
    });

    // Create Batch construct (compute environment, job queue, job definition)
    this.batchConstruct = new BatchConstruct(this, 'Batch', {
      config,
      ecrRepositoryUri: this.ecrConstruct.repositoryUri,
    });

    // Create scheduler construct (optional, based on configuration)
    if (config.scheduler.enabled) {
      this.schedulerConstruct = new SchedulerConstruct(this, 'Scheduler', {
        config,
        jobQueue: this.batchConstruct.jobQueue,
        jobDefinition: this.batchConstruct.jobDefinition,
      });
    }

    // Create notifications construct (SNS, CloudWatch alarms, EventBridge rules)
    this.notificationsConstruct = new NotificationsConstruct(this, 'Notifications', {
      config,
      jobQueueArn: this.batchConstruct.jobQueue.jobQueueArn,
      jobDefinitionArn: this.batchConstruct.jobDefinition.jobDefinitionArn,
    });

    // Create stack outputs for key resource ARNs and URIs
    this.createStackOutputs(config);

    // Add cdk-nag compliance checks with documented suppressions
    this.addCdkNagChecks();
  }

  /**
   * Validates the stack configuration before deployment
   * Requirements: 8.4, 8.5
   */
  private validateConfiguration(config: BatchStackConfig): void {
    try {
      // Use the validation function from types.ts
      const validationResult = validateConfig(config);

      if (!validationResult.isValid) {
        const errorMessages = validationResult.errors
          .map(error => `${error.field}: ${error.message}`)
          .join('\n');

        throw new Error(`Configuration validation failed:\n${errorMessages}`);
      }

      // Additional stack-level validations
      this.validateStackSpecificRequirements(config);
    } catch (error) {
      throw new Error(`Stack configuration validation failed: ${error}`);
    }
  }

  /**
   * Validates stack-specific requirements beyond basic configuration
   * Requirements: 8.4, 8.5
   */
  private validateStackSpecificRequirements(config: BatchStackConfig): void {
    // Note: Skip account/region validation during synthesis as they may be tokens
    // The validation will occur during deployment when actual values are resolved

    // Validate that notification emails are provided
    if (!config.notifications.emails || config.notifications.emails.length === 0) {
      throw new Error('At least one notification email address is required');
    }

    // Validate scheduler configuration consistency
    if (config.scheduler.enabled) {
      if (!config.scheduler.scheduleExpression || !config.scheduler.jobName) {
        throw new Error('scheduleExpression and jobName are required when scheduler is enabled');
      }
    }
  }

  /**
   * Applies stack-level tags with Project, Env, and Owner
   * Requirements: 8.1, 8.2, 8.3
   */
  private applyStackTags(config: BatchStackConfig): void {
    applyCustomTags(this, config, {
      Component: 'BatchStack',
      Purpose: 'AWS Batch Infrastructure',
      Version: '1.0.0',
      ManagedBy: 'CDK',
    });
  }

  /**
   * Creates stack outputs for key resource ARNs and URIs
   * Requirements: 8.4, 8.5
   */
  private createStackOutputs(config: BatchStackConfig): void {
    // ECR Repository URI (for use in CI/CD pipelines)
    new cdk.CfnOutput(this, 'EcrRepositoryUri', {
      value: this.ecrConstruct.repositoryUri,
      description: 'ECR repository URI for container images',
      exportName: `${createStackName(config)}-ecr-repository-uri`,
    });

    // ECR Repository ARN
    new cdk.CfnOutput(this, 'EcrRepositoryArn', {
      value: this.ecrConstruct.repositoryArn,
      description: 'ECR repository ARN',
      exportName: `${createStackName(config)}-ecr-repository-arn`,
    });

    // Batch Compute Environment ARN
    new cdk.CfnOutput(this, 'ComputeEnvironmentArn', {
      value: this.batchConstruct.computeEnvironment.computeEnvironmentArn,
      description: 'AWS Batch compute environment ARN',
      exportName: `${createStackName(config)}-compute-environment-arn`,
    });

    // Batch Job Queue ARN
    new cdk.CfnOutput(this, 'JobQueueArn', {
      value: this.batchConstruct.jobQueue.jobQueueArn,
      description: 'AWS Batch job queue ARN',
      exportName: `${createStackName(config)}-job-queue-arn`,
    });

    // Batch Job Definition ARN
    new cdk.CfnOutput(this, 'JobDefinitionArn', {
      value: this.batchConstruct.jobDefinition.jobDefinitionArn,
      description: 'AWS Batch job definition ARN',
      exportName: `${createStackName(config)}-job-definition-arn`,
    });

    // Job Execution Role ARN (for external integrations)
    new cdk.CfnOutput(this, 'JobExecutionRoleArn', {
      value: this.batchConstruct.jobExecutionRole.roleArn,
      description: 'IAM role ARN for job execution',
      exportName: `${createStackName(config)}-job-execution-role-arn`,
    });

    // Job Role ARN (for runtime permissions)
    new cdk.CfnOutput(this, 'JobRoleArn', {
      value: this.batchConstruct.jobRole.roleArn,
      description: 'IAM role ARN for job runtime',
      exportName: `${createStackName(config)}-job-role-arn`,
    });

    // CloudWatch Log Group Name
    new cdk.CfnOutput(this, 'LogGroupName', {
      value: this.batchConstruct.logGroup.logGroupName,
      description: 'CloudWatch log group name for batch jobs',
      exportName: `${createStackName(config)}-log-group-name`,
    });

    // SNS Topic ARN (for external notification integrations)
    new cdk.CfnOutput(this, 'SnsTopicArn', {
      value: this.notificationsConstruct.snsTopic.topicArn,
      description: 'SNS topic ARN for batch job notifications',
      exportName: `${createStackName(config)}-sns-topic-arn`,
    });

    // EventBridge Rule ARN (if scheduler is enabled)
    if (this.schedulerConstruct?.eventRule) {
      new cdk.CfnOutput(this, 'SchedulerRuleArn', {
        value: this.schedulerConstruct.eventRule.ruleArn,
        description: 'EventBridge rule ARN for job scheduling',
        exportName: `${createStackName(config)}-scheduler-rule-arn`,
      });
    }

    // CloudWatch Alarm ARN
    new cdk.CfnOutput(this, 'FailedJobsAlarmArn', {
      value: this.notificationsConstruct.failedJobsAlarm.alarmArn,
      description: 'CloudWatch alarm ARN for failed jobs monitoring',
      exportName: `${createStackName(config)}-failed-jobs-alarm-arn`,
    });
  }

  /**
   * Adds cdk-nag compliance checks with documented suppressions
   * Requirements: 8.4, 8.5
   */
  private addCdkNagChecks(): void {
    // Add AWS Solutions checks to the stack
    cdk.Aspects.of(this).add(new AwsSolutionsChecks({ verbose: true }));

    // Document and implement necessary suppressions with clear justifications
    this.addCdkNagSuppressions();
  }

  /**
   * Adds documented cdk-nag suppressions with clear justifications
   * Requirements: 8.4, 8.5
   */
  private addCdkNagSuppressions(): void {
    // Suppress ECR GetAuthorizationToken wildcard requirement
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      `/${this.stackName}/Batch/JobExecutionRole/DefaultPolicy/Resource`,
      [
        {
          id: 'AwsSolutions-IAM5',
          reason:
            'ECR GetAuthorizationToken action requires wildcard resource as per AWS documentation. This is a standard requirement for ECR access.',
          appliesTo: ['Resource::*'],
        },
      ]
    );

    // Suppress ECR access policy wildcard (only if ECR is created)
    if (this.config.ecr.create) {
      NagSuppressions.addResourceSuppressionsByPath(
        this,
        `/${this.stackName}/Ecr/EcrAccessPolicy/Resource`,
        [
          {
            id: 'AwsSolutions-IAM5',
            reason:
              'ECR GetAuthorizationToken action requires wildcard resource as per AWS documentation. This is a standard requirement for ECR access.',
            appliesTo: ['Resource::*'],
          },
        ]
      );
    }

    // Suppress AWS managed policy usage for ECS Task Execution Role
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      `/${this.stackName}/Batch/JobExecutionRole/Resource`,
      [
        {
          id: 'AwsSolutions-IAM4',
          reason:
            'AmazonECSTaskExecutionRolePolicy is the AWS recommended managed policy for ECS task execution. It provides the minimum required permissions for ECS tasks to pull container images and write logs.',
          appliesTo: [
            'Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy',
          ],
        },
      ]
    );

    // Suppress CloudWatch Logs wildcard for batch job logs
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      `/${this.stackName}/Batch/JobRole/DefaultPolicy/Resource`,
      [
        {
          id: 'AwsSolutions-IAM5',
          reason:
            'CloudWatch Logs permissions use wildcard for /aws/batch/* log groups to allow dynamic log stream creation by batch jobs.',
          appliesTo: [`Resource::arn:aws:logs:${this.config.region}:${this.config.account}:log-group:/aws/batch/*`],
        },
      ]
    );

    // Suppress SNS topic policy if needed (for cross-account access)
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      `/${this.stackName}/Notifications/NotificationsTopic/Resource`,
      [
        {
          id: 'AwsSolutions-SNS2',
          reason: 'SNS topic uses KMS encryption with customer-managed key for enhanced security.',
        },
        {
          id: 'AwsSolutions-SNS3',
          reason:
            'SNS topic does not require SSL-only policy as it is used internally within the same account and encrypted with KMS.',
        },
      ]
    );

    // Suppress EventBridge rule target permissions
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      `/${this.stackName}/Notifications/EventBridgeToSnsRole/DefaultPolicy/Resource`,
      [
        {
          id: 'AwsSolutions-IAM5',
          reason:
            'EventBridge service role requires specific permissions to publish to SNS topic and use KMS key for encryption.',
          appliesTo: [
            'Action::kms:Decrypt',
            'Action::kms:DescribeKey',
            'Action::kms:Encrypt',
            'Action::kms:GenerateDataKey*',
            'Action::kms:ReEncrypt*',
          ],
        },
      ]
    );

    // Suppress Batch service role permissions if needed (only if compute environment is created)
    if (this.config.batch.compute.create) {
      NagSuppressions.addResourceSuppressionsByPath(
        this,
        `/${this.stackName}/Batch/ComputeEnvironment/Resource`,
        [
          {
            id: 'AwsSolutions-BATCH1',
            reason:
              'Fargate compute environment does not require EC2 key pair as containers are managed by AWS Fargate.',
          },
        ]
      );
    }

    // Suppress scheduler role permissions if scheduler is enabled
    if (this.schedulerConstruct) {
      NagSuppressions.addResourceSuppressionsByPath(
        this,
        `/${this.stackName}/Scheduler/EventBridgeRole/DefaultPolicy/Resource`,
        [
          {
            id: 'AwsSolutions-IAM5',
            reason:
              'EventBridge scheduler role requires batch:SubmitJob and describe permissions scoped to specific job queue and definition ARNs.',
            appliesTo: [
              'Action::batch:DescribeJobDefinitions',
              'Action::batch:DescribeJobQueues',
              'Action::batch:SubmitJob',
            ],
          },
        ]
      );
    }

    // Suppress CloudWatch alarm actions
    NagSuppressions.addResourceSuppressionsByPath(
      this,
      `/${this.stackName}/Notifications/FailedJobsAlarm/Resource`,
      [
        {
          id: 'AwsSolutions-CW4',
          reason:
            'CloudWatch alarm uses SNS topic for notifications which is the recommended approach for batch job monitoring.',
        },
      ]
    );
  }

  /**
   * Gets comprehensive stack outputs for external consumption
   * Requirements: 8.4, 8.5
   */
  public getStackOutputs() {
    return {
      // ECR outputs
      ecrRepositoryUri: this.ecrConstruct.repositoryUri,
      ecrRepositoryArn: this.ecrConstruct.repositoryArn,

      // Batch outputs
      computeEnvironmentArn: this.batchConstruct.computeEnvironment.computeEnvironmentArn,
      jobQueueArn: this.batchConstruct.jobQueue.jobQueueArn,
      jobDefinitionArn: this.batchConstruct.jobDefinition.jobDefinitionArn,
      jobExecutionRoleArn: this.batchConstruct.jobExecutionRole.roleArn,
      jobRoleArn: this.batchConstruct.jobRole.roleArn,
      logGroupName: this.batchConstruct.logGroup.logGroupName,

      // Notifications outputs
      snsTopicArn: this.notificationsConstruct.snsTopic.topicArn,
      failedJobsAlarmArn: this.notificationsConstruct.failedJobsAlarm.alarmArn,

      // Scheduler outputs (if enabled)
      schedulerRuleArn: this.schedulerConstruct?.eventRule?.ruleArn,
      schedulerRoleArn: this.schedulerConstruct?.eventRole?.roleArn,
    };
  }
}
