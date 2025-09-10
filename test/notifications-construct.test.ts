import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { NotificationsConstruct } from '../lib/constructs/notifications';
import { BatchStackConfig } from '../lib/types';

describe('NotificationsConstruct', () => {
  let app: cdk.App;
  let stack: cdk.Stack;
  let config: BatchStackConfig;

  beforeEach(() => {
    app = new cdk.App();
    stack = new cdk.Stack(app, 'TestStack');

    config = {
      projectKey: 'test-project',
      envName: 'dev',
      account: '123456789012',
      region: 'us-east-1',
      ecr: {
        create: true,
        repoName: 'test-repo',
      },
      batch: {
        compute: {
          create: true,
          type: 'FARGATE',
          maxvCpus: 256,
          vpcId: 'vpc-12345678',
          subnetIds: ['subnet-12345678'],
          securityGroupIds: ['sg-12345678'],
        },
        jobQueue: {
          create: true,
          priority: 1,
        },
        jobDefinition: {
          name: 'test-job',
          cpu: 256,
          memory: 512,
          command: ['echo', 'hello'],
          environment: { ENV: 'test' },
        },
      },
      scheduler: {
        enabled: false,
      },
      notifications: {
        emails: ['test@example.com', 'admin@example.com'],
        alarmPeriodMinutes: 5,
        failedJobsThreshold: 1,
        evaluationPeriods: 2,
      },
    };
  });

  test('creates SNS topic with KMS encryption', () => {
    new NotificationsConstruct(stack, 'TestNotifications', {
      config,
      jobQueueArn: 'arn:aws:batch:us-east-1:123456789012:job-queue/test-queue',
      jobDefinitionArn: 'arn:aws:batch:us-east-1:123456789012:job-definition/test-job:1',
    });

    const template = Template.fromStack(stack);

    // Verify KMS key is created
    template.hasResourceProperties('AWS::KMS::Key', {
      Description: 'KMS key for test-project-dev Batch notifications SNS topic',
      EnableKeyRotation: true,
    });

    // Verify KMS alias is created
    template.hasResourceProperties('AWS::KMS::Alias', {
      AliasName: 'alias/test-project-dev-batch-notifications',
    });

    // Verify SNS topic is created with KMS encryption
    template.hasResourceProperties('AWS::SNS::Topic', {
      TopicName: 'test-project-dev-batch-notifications',
      DisplayName: 'test-project dev Batch Job Notifications',
    });
  });

  test('creates email subscriptions for all configured emails', () => {
    new NotificationsConstruct(stack, 'TestNotifications', {
      config,
      jobQueueArn: 'arn:aws:batch:us-east-1:123456789012:job-queue/test-queue',
      jobDefinitionArn: 'arn:aws:batch:us-east-1:123456789012:job-definition/test-job:1',
    });

    const template = Template.fromStack(stack);

    // Verify email subscriptions are created
    template.hasResourceProperties('AWS::SNS::Subscription', {
      Protocol: 'email',
      Endpoint: 'test@example.com',
    });

    template.hasResourceProperties('AWS::SNS::Subscription', {
      Protocol: 'email',
      Endpoint: 'admin@example.com',
    });
  });

  test('creates EventBridge rule for Batch job state changes with FAILED status', () => {
    const jobQueueArn = 'arn:aws:batch:us-east-1:123456789012:job-queue/test-queue';
    const jobDefinitionArn = 'arn:aws:batch:us-east-1:123456789012:job-definition/test-job:1';

    new NotificationsConstruct(stack, 'TestNotifications', {
      config,
      jobQueueArn,
      jobDefinitionArn,
    });

    const template = Template.fromStack(stack);

    // Verify EventBridge rule is created
    template.hasResourceProperties('AWS::Events::Rule', {
      Name: 'test-project-dev-batch-job-failures',
      Description: 'Captures AWS Batch job state changes for FAILED status',
      EventPattern: {
        source: ['aws.batch'],
        'detail-type': ['Batch Job State Change'],
        detail: {
          jobStatus: ['FAILED'],
          jobQueue: [jobQueueArn],
          jobDefinition: [jobDefinitionArn],
        },
      },
    });
  });

  test('creates IAM role for EventBridge with proper SNS permissions', () => {
    new NotificationsConstruct(stack, 'TestNotifications', {
      config,
      jobQueueArn: 'arn:aws:batch:us-east-1:123456789012:job-queue/test-queue',
      jobDefinitionArn: 'arn:aws:batch:us-east-1:123456789012:job-definition/test-job:1',
    });

    const template = Template.fromStack(stack);

    // Verify IAM role is created for EventBridge
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'test-project-dev-eventbridge-sns-role',
      AssumeRolePolicyDocument: {
        Statement: [
          {
            Effect: 'Allow',
            Principal: {
              Service: 'events.amazonaws.com',
            },
            Action: 'sts:AssumeRole',
          },
        ],
      },
    });

    // Verify IAM policy allows SNS publish (check that at least one statement allows SNS publish)
    const policies = template.findResources('AWS::IAM::Policy');
    const policyKeys = Object.keys(policies);
    expect(policyKeys.length).toBeGreaterThan(0);

    const policy = policies[policyKeys[0]];
    const statements = policy.Properties.PolicyDocument.Statement;
    const snsPublishStatement = statements.find(
      (stmt: any) =>
        stmt.Action === 'sns:Publish' ||
        (Array.isArray(stmt.Action) && stmt.Action.includes('sns:Publish'))
    );
    expect(snsPublishStatement).toBeDefined();
    expect(snsPublishStatement.Effect).toBe('Allow');
  });

  test('creates CloudWatch alarm for failed jobs metric', () => {
    new NotificationsConstruct(stack, 'TestNotifications', {
      config,
      jobQueueArn: 'arn:aws:batch:us-east-1:123456789012:job-queue/test-queue',
      jobDefinitionArn: 'arn:aws:batch:us-east-1:123456789012:job-definition/test-job:1',
    });

    const template = Template.fromStack(stack);

    // Verify CloudWatch alarm is created
    template.hasResourceProperties('AWS::CloudWatch::Alarm', {
      AlarmName: 'test-project-dev-batch-failed-jobs',
      AlarmDescription: 'Alarm for failed AWS Batch jobs in test-project dev environment',
      MetricName: 'FailedJobs',
      Namespace: 'AWS/Batch',
      Statistic: 'Sum',
      Period: 300, // 5 minutes in seconds
      Threshold: 1,
      EvaluationPeriods: 2,
      ComparisonOperator: 'GreaterThanOrEqualToThreshold',
      TreatMissingData: 'notBreaching',
      Dimensions: [
        {
          Name: 'JobQueue',
          Value: 'test-queue',
        },
      ],
    });
  });

  test('configures alarm actions to send notifications to SNS', () => {
    new NotificationsConstruct(stack, 'TestNotifications', {
      config,
      jobQueueArn: 'arn:aws:batch:us-east-1:123456789012:job-queue/test-queue',
      jobDefinitionArn: 'arn:aws:batch:us-east-1:123456789012:job-definition/test-job:1',
    });

    const template = Template.fromStack(stack);

    // Verify alarm has SNS actions configured
    const snsTopics = template.findResources('AWS::SNS::Topic');
    const snsTopicKeys = Object.keys(snsTopics);

    template.hasResourceProperties('AWS::CloudWatch::Alarm', {
      AlarmActions: [
        {
          Ref: snsTopicKeys[0],
        },
      ],
      OKActions: [
        {
          Ref: snsTopicKeys[0],
        },
      ],
    });
  });

  test('applies consistent tags to all resources', () => {
    new NotificationsConstruct(stack, 'TestNotifications', {
      config,
      jobQueueArn: 'arn:aws:batch:us-east-1:123456789012:job-queue/test-queue',
      jobDefinitionArn: 'arn:aws:batch:us-east-1:123456789012:job-definition/test-job:1',
    });

    const template = Template.fromStack(stack);

    // Check that resources have proper tags (order may vary)
    const expectedTagValues = {
      Project: 'test-project',
      Env: 'dev',
      Owner: 'DevOps',
      Component: 'Notifications',
    };

    // Verify SNS topic has all expected tags
    const snsTopics = template.findResources('AWS::SNS::Topic');
    const snsTopicKeys = Object.keys(snsTopics);
    expect(snsTopicKeys.length).toBeGreaterThan(0);

    const snsTopic = snsTopics[snsTopicKeys[0]];
    const snsTopicTags = snsTopic.Properties.Tags;

    Object.entries(expectedTagValues).forEach(([key, value]) => {
      const tag = snsTopicTags.find((t: any) => t.Key === key);
      expect(tag).toBeDefined();
      expect(tag.Value).toBe(value);
    });

    // Verify KMS key has all expected tags
    const kmsKeys = template.findResources('AWS::KMS::Key');
    const kmsKeyKeys = Object.keys(kmsKeys);
    expect(kmsKeyKeys.length).toBeGreaterThan(0);

    const kmsKey = kmsKeys[kmsKeyKeys[0]];
    const kmsKeyTags = kmsKey.Properties.Tags;

    Object.entries(expectedTagValues).forEach(([key, value]) => {
      const tag = kmsKeyTags.find((t: any) => t.Key === key);
      expect(tag).toBeDefined();
      expect(tag.Value).toBe(value);
    });
  });

  test('uses default evaluation periods when not specified', () => {
    const configWithoutEvaluationPeriods = {
      ...config,
      notifications: {
        ...config.notifications,
        evaluationPeriods: undefined,
      },
    };

    new NotificationsConstruct(stack, 'TestNotifications', {
      config: configWithoutEvaluationPeriods,
      jobQueueArn: 'arn:aws:batch:us-east-1:123456789012:job-queue/test-queue',
      jobDefinitionArn: 'arn:aws:batch:us-east-1:123456789012:job-definition/test-job:1',
    });

    const template = Template.fromStack(stack);

    // Verify alarm uses default evaluation periods (1)
    template.hasResourceProperties('AWS::CloudWatch::Alarm', {
      EvaluationPeriods: 1,
    });
  });

  test('extracts job queue name correctly from ARN', () => {
    new NotificationsConstruct(stack, 'TestNotifications', {
      config,
      jobQueueArn: 'arn:aws:batch:us-east-1:123456789012:job-queue/my-complex-queue-name',
      jobDefinitionArn: 'arn:aws:batch:us-east-1:123456789012:job-definition/test-job:1',
    });

    const template = Template.fromStack(stack);

    // Verify CloudWatch alarm uses correct job queue name in dimensions
    template.hasResourceProperties('AWS::CloudWatch::Alarm', {
      Dimensions: [
        {
          Name: 'JobQueue',
          Value: 'my-complex-queue-name',
        },
      ],
    });
  });
});
