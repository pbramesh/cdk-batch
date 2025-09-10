import * as cdk from 'aws-cdk-lib';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as snsSubscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cloudwatchActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import { Construct } from 'constructs';
import { BatchStackConfig } from '../types';

/**
 * Properties for the NotificationsConstruct
 */
export interface NotificationsConstructProps {
  /** Configuration for the notifications */
  config: BatchStackConfig;
  /** ARN of the job queue for monitoring */
  jobQueueArn: string;
  /** ARN of the job definition for monitoring */
  jobDefinitionArn: string;
}

/**
 * Construct that creates SNS topic, CloudWatch alarms, and EventBridge rules
 * for monitoring AWS Batch job failures and sending notifications
 */
export class NotificationsConstruct extends Construct {
  /** The SNS topic for notifications */
  public readonly snsTopic: sns.Topic;

  /** The CloudWatch alarm for failed jobs */
  public readonly failedJobsAlarm: cloudwatch.Alarm;

  /** The EventBridge rule for job state changes */
  public readonly jobStateChangeRule: events.Rule;

  constructor(scope: Construct, id: string, props: NotificationsConstructProps) {
    super(scope, id);

    const { config, jobQueueArn, jobDefinitionArn } = props;
    const { projectKey, envName, notifications } = config;

    // Create KMS key for SNS topic encryption
    const snsKmsKey = new kms.Key(this, 'SnsKmsKey', {
      description: `KMS key for ${projectKey}-${envName} Batch notifications SNS topic`,
      enableKeyRotation: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // For dev environments
    });

    // Add key alias for easier identification
    new kms.Alias(this, 'SnsKmsKeyAlias', {
      aliasName: `alias/${projectKey}-${envName}-batch-notifications`,
      targetKey: snsKmsKey,
    });

    // Create SNS topic with KMS encryption
    this.snsTopic = new sns.Topic(this, 'NotificationsTopic', {
      topicName: `${projectKey}-${envName}-batch-notifications`,
      displayName: `${projectKey} ${envName} Batch Job Notifications`,
      masterKey: snsKmsKey,
    });

    // Add email subscriptions
    notifications.emails.forEach(email => {
      this.snsTopic.addSubscription(
        new snsSubscriptions.EmailSubscription(email, {
          json: false, // Send plain text notifications
        })
      );
    });

    // Create EventBridge rule for Batch job state changes (FAILED status)
    this.jobStateChangeRule = new events.Rule(this, 'BatchJobStateChangeRule', {
      ruleName: `${projectKey}-${envName}-batch-job-failures`,
      description: 'Captures AWS Batch job state changes for FAILED status',
      eventPattern: {
        source: ['aws.batch'],
        detailType: ['Batch Job State Change'],
        detail: {
          jobStatus: ['FAILED'],
          jobQueue: [jobQueueArn],
          jobDefinition: [jobDefinitionArn],
        },
      },
    });

    // Create IAM role for EventBridge to publish to SNS
    const eventBridgeRole = new iam.Role(this, 'EventBridgeToSnsRole', {
      roleName: `${projectKey}-${envName}-eventbridge-sns-role`,
      assumedBy: new iam.ServicePrincipal('events.amazonaws.com'),
      description: 'Role for EventBridge to publish Batch job failure notifications to SNS',
    });

    // Grant EventBridge permission to publish to SNS topic
    this.snsTopic.grantPublish(eventBridgeRole);

    // Grant EventBridge permission to use the KMS key
    snsKmsKey.grantEncryptDecrypt(eventBridgeRole);

    // Add SNS topic as target for the EventBridge rule
    this.jobStateChangeRule.addTarget(
      new targets.SnsTopic(this.snsTopic, {
        role: eventBridgeRole,
        message: events.RuleTargetInput.fromObject({
          source: 'AWS Batch Job Failure',
          jobName: events.EventField.fromPath('$.detail.jobName'),
          jobId: events.EventField.fromPath('$.detail.jobId'),
          jobQueue: events.EventField.fromPath('$.detail.jobQueue'),
          jobDefinition: events.EventField.fromPath('$.detail.jobDefinition'),
          jobStatus: events.EventField.fromPath('$.detail.jobStatus'),
          statusReason: events.EventField.fromPath('$.detail.statusReason'),
          createdAt: events.EventField.fromPath('$.detail.createdAt'),
          startedAt: events.EventField.fromPath('$.detail.startedAt'),
          stoppedAt: events.EventField.fromPath('$.detail.stoppedAt'),
          account: events.EventField.fromPath('$.account'),
          region: events.EventField.fromPath('$.region'),
          time: events.EventField.fromPath('$.time'),
        }),
      })
    );

    // Create CloudWatch alarm for AWS/Batch JobsFailed metric
    this.failedJobsAlarm = new cloudwatch.Alarm(this, 'FailedJobsAlarm', {
      alarmName: `${projectKey}-${envName}-batch-failed-jobs`,
      alarmDescription: `Alarm for failed AWS Batch jobs in ${projectKey} ${envName} environment`,
      metric: new cloudwatch.Metric({
        namespace: 'AWS/Batch',
        metricName: 'FailedJobs',
        dimensionsMap: {
          JobQueue: this.extractJobQueueName(jobQueueArn),
        },
        statistic: 'Sum',
        period: cdk.Duration.minutes(notifications.alarmPeriodMinutes),
      }),
      threshold: notifications.failedJobsThreshold,
      evaluationPeriods: notifications.evaluationPeriods || 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });

    // Add SNS topic as alarm action
    this.failedJobsAlarm.addAlarmAction(new cloudwatchActions.SnsAction(this.snsTopic));

    // Add OK action to notify when alarm recovers
    this.failedJobsAlarm.addOkAction(new cloudwatchActions.SnsAction(this.snsTopic));

    // Apply tags to all resources
    this.applyTags(projectKey, envName);
  }

  /**
   * Extract job queue name from ARN for CloudWatch metric dimension
   */
  private extractJobQueueName(jobQueueArn: string): string {
    // ARN format: arn:aws:batch:region:account:job-queue/queue-name
    const arnParts = jobQueueArn.split('/');
    return arnParts[arnParts.length - 1];
  }

  /**
   * Apply consistent tags to all resources in this construct
   */
  private applyTags(projectKey: string, envName: string): void {
    const tags = {
      Project: projectKey,
      Env: envName,
      Owner: 'DevOps',
      Component: 'Notifications',
    };

    Object.entries(tags).forEach(([key, value]) => {
      cdk.Tags.of(this).add(key, value);
    });
  }
}
