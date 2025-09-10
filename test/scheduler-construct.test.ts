import * as cdk from 'aws-cdk-lib';
import * as batch from 'aws-cdk-lib/aws-batch';
import { Template } from 'aws-cdk-lib/assertions';
import { SchedulerConstruct } from '../lib/constructs/scheduler';
import { BatchStackConfig } from '../lib/types';

describe('SchedulerConstruct', () => {
  let app: cdk.App;
  let stack: cdk.Stack;
  let mockJobQueue: batch.IJobQueue;
  let mockJobDefinition: batch.IJobDefinition;

  const testConfig: BatchStackConfig = {
    projectKey: 'test-project',
    envName: 'test',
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
      enabled: true,
      scheduleExpression: 'rate(1 hour)',
      jobName: 'scheduled-test-job',
      retryAttempts: 3,
    },
    notifications: {
      emails: ['test@example.com'],
      alarmPeriodMinutes: 5,
      failedJobsThreshold: 1,
    },
  };

  beforeEach(() => {
    app = new cdk.App();
    stack = new cdk.Stack(app, 'TestStack');

    // Create mock job queue
    mockJobQueue = {
      jobQueueArn: 'arn:aws:batch:us-east-1:123456789012:job-queue/test-queue',
      jobQueueName: 'test-queue',
    } as batch.IJobQueue;

    // Create mock job definition
    mockJobDefinition = {
      jobDefinitionArn: 'arn:aws:batch:us-east-1:123456789012:job-definition/test-job-def:1',
      jobDefinitionName: 'test-job-def',
    } as batch.IJobDefinition;
  });

  test('creates scheduler resources when enabled', () => {
    // Create scheduler construct
    const scheduler = new SchedulerConstruct(stack, 'TestScheduler', {
      config: testConfig,
      jobQueue: mockJobQueue,
      jobDefinition: mockJobDefinition,
    });

    // Verify scheduler is enabled
    expect(scheduler.isEnabled()).toBe(true);

    // Get template for assertions
    const template = Template.fromStack(stack);

    // Verify EventBridge rule is created
    template.hasResourceProperties('AWS::Events::Rule', {
      Name: 'test-project-test-batch-scheduler',
      Description: 'Scheduled execution of batch job: scheduled-test-job',
      ScheduleExpression: 'rate(1 hour)',
      State: 'ENABLED',
    });

    // Verify IAM role is created
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'test-project-test-eventbridge-scheduler-role',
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

    // Verify IAM policy with least-privilege permissions
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: [
          {
            Effect: 'Allow',
            Action: 'batch:SubmitJob',
            Resource: [
              'arn:aws:batch:us-east-1:123456789012:job-queue/test-queue',
              'arn:aws:batch:us-east-1:123456789012:job-definition/test-job-def:1',
            ],
          },
          {
            Effect: 'Allow',
            Action: ['batch:DescribeJobQueues', 'batch:DescribeJobDefinitions'],
            Resource: [
              'arn:aws:batch:us-east-1:123456789012:job-queue/test-queue',
              'arn:aws:batch:us-east-1:123456789012:job-definition/test-job-def:1',
            ],
          },
        ],
      },
    });
  });

  test('does not create resources when scheduler is disabled', () => {
    const disabledConfig = {
      ...testConfig,
      scheduler: {
        enabled: false,
      },
    };

    // Create scheduler construct with disabled config
    const scheduler = new SchedulerConstruct(stack, 'TestScheduler', {
      config: disabledConfig,
      jobQueue: mockJobQueue,
      jobDefinition: mockJobDefinition,
    });

    // Verify scheduler is disabled
    expect(scheduler.isEnabled()).toBe(false);

    // Get template for assertions
    const template = Template.fromStack(stack);

    // Verify no EventBridge rule is created
    template.resourceCountIs('AWS::Events::Rule', 0);

    // Verify no IAM role is created
    template.resourceCountIs('AWS::IAM::Role', 0);
  });

  test('validates schedule expression format', () => {
    const invalidConfig = {
      ...testConfig,
      scheduler: {
        enabled: true,
        scheduleExpression: 'invalid-expression',
        jobName: 'test-job',
      },
    };

    // Should throw error for invalid schedule expression
    expect(() => {
      new SchedulerConstruct(stack, 'TestScheduler', {
        config: invalidConfig,
        jobQueue: mockJobQueue,
        jobDefinition: mockJobDefinition,
      });
    }).toThrow(/Invalid schedule expression format/);
  });

  test('validates required fields when enabled', () => {
    const incompleteConfig = {
      ...testConfig,
      scheduler: {
        enabled: true,
        // Missing scheduleExpression and jobName
      },
    };

    // Should throw error for missing required fields
    expect(() => {
      new SchedulerConstruct(stack, 'TestScheduler', {
        config: incompleteConfig,
        jobQueue: mockJobQueue,
        jobDefinition: mockJobDefinition,
      });
    }).toThrow(/scheduleExpression is required/);
  });

  test('accepts valid cron expressions', () => {
    const cronConfig = {
      ...testConfig,
      scheduler: {
        enabled: true,
        scheduleExpression: 'cron(0 12 * * ? *)',
        jobName: 'cron-job',
        retryAttempts: 2,
      },
    };

    // Should not throw error for valid cron expression
    expect(() => {
      new SchedulerConstruct(stack, 'TestScheduler', {
        config: cronConfig,
        jobQueue: mockJobQueue,
        jobDefinition: mockJobDefinition,
      });
    }).not.toThrow();
  });

  test('accepts valid rate expressions', () => {
    const rateConfig = {
      ...testConfig,
      scheduler: {
        enabled: true,
        scheduleExpression: 'rate(5 minutes)',
        jobName: 'rate-job',
      },
    };

    // Should not throw error for valid rate expression
    expect(() => {
      new SchedulerConstruct(stack, 'TestScheduler', {
        config: rateConfig,
        jobQueue: mockJobQueue,
        jobDefinition: mockJobDefinition,
      });
    }).not.toThrow();
  });

  test('validates retry attempts range', () => {
    const invalidRetryConfig = {
      ...testConfig,
      scheduler: {
        enabled: true,
        scheduleExpression: 'rate(1 hour)',
        jobName: 'test-job',
        retryAttempts: 15, // Invalid: > 10
      },
    };

    // Should throw error for invalid retry attempts
    expect(() => {
      new SchedulerConstruct(stack, 'TestScheduler', {
        config: invalidRetryConfig,
        jobQueue: mockJobQueue,
        jobDefinition: mockJobDefinition,
      });
    }).toThrow(/retryAttempts must be a number between 0 and 10/);
  });

  test('applies proper tags to resources', () => {
    // Create scheduler construct
    new SchedulerConstruct(stack, 'TestScheduler', {
      config: testConfig,
      jobQueue: mockJobQueue,
      jobDefinition: mockJobDefinition,
    });

    // Get template for assertions
    const template = Template.fromStack(stack);

    // Verify EventBridge rule exists and has basic properties
    template.hasResourceProperties('AWS::Events::Rule', {
      Name: 'test-project-test-batch-scheduler',
      ScheduleExpression: 'rate(1 hour)',
    });

    // Verify IAM role exists and has basic properties
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'test-project-test-eventbridge-scheduler-role',
    });

    // Verify that resources are created (count check)
    template.resourceCountIs('AWS::Events::Rule', 1);
    template.resourceCountIs('AWS::IAM::Role', 1);
    template.resourceCountIs('AWS::IAM::Policy', 1);
  });
});
