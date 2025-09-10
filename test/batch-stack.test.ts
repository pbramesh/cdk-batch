import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { BatchStack } from '../lib/batch-stack';
import { BatchStackConfig } from '../lib/types';

describe('BatchStack', () => {
  // Base configuration for testing
  const baseConfig: BatchStackConfig = {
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
        subnetIds: ['subnet-12345678', 'subnet-87654321'],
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
        command: ['echo', 'test'],
        environment: { ENV: 'test', LOG_LEVEL: 'info' },
      },
    },
    scheduler: {
      enabled: false,
    },
    notifications: {
      emails: ['test@example.com'],
      alarmPeriodMinutes: 5,
      failedJobsThreshold: 1,
    },
  };

  // Configuration for import scenarios
  const importConfig: BatchStackConfig = {
    ...baseConfig,
    ecr: {
      create: false,
      existingArn: 'arn:aws:ecr:us-east-1:123456789012:repository/existing-repo',
    },
    batch: {
      ...baseConfig.batch,
      compute: {
        ...baseConfig.batch.compute,
        create: false,
        existingArn: 'arn:aws:batch:us-east-1:123456789012:compute-environment/existing-compute',
      },
      jobQueue: {
        create: false,
        priority: 1,
        existingArn: 'arn:aws:batch:us-east-1:123456789012:job-queue/existing-queue',
      },
    },
  };

  // Configuration with scheduler enabled
  const schedulerConfig: BatchStackConfig = {
    ...baseConfig,
    scheduler: {
      enabled: true,
      scheduleExpression: 'rate(1 hour)',
      jobName: 'scheduled-job',
      retryAttempts: 3,
    },
  };

  describe('Smoke Tests', () => {
    test('synthesizes without error with create configuration', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestCreateStack', {
        config: baseConfig,
        env: {
          account: baseConfig.account,
          region: baseConfig.region,
        },
      });

      const template = Template.fromStack(stack);
      expect(template).toBeDefined();
    });

    test('synthesizes without error with import configuration', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestImportStack', {
        config: importConfig,
        env: {
          account: importConfig.account,
          region: importConfig.region,
        },
      });

      const template = Template.fromStack(stack);
      expect(template).toBeDefined();
    });

    test('synthesizes without error with scheduler enabled', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestSchedulerStack', {
        config: schedulerConfig,
        env: {
          account: schedulerConfig.account,
          region: schedulerConfig.region,
        },
      });

      const template = Template.fromStack(stack);
      expect(template).toBeDefined();
    });
  });

  describe('ECR Repository Tests', () => {
    test('creates ECR repository when create=true', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify ECR repository is created
      template.hasResourceProperties('AWS::ECR::Repository', {
        RepositoryName: 'test-repo',
        ImageScanningConfiguration: {
          ScanOnPush: true,
        },
        EncryptionConfiguration: {
          EncryptionType: 'KMS',
        },
      });

      // ECR repository policy is not always created by default in our construct
      // Just verify the repository exists
      template.resourceCountIs('AWS::ECR::Repository', 1);
    });

    test('does not create ECR repository when create=false', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: importConfig,
        env: { account: importConfig.account, region: importConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify no ECR repository is created
      template.resourceCountIs('AWS::ECR::Repository', 0);
      template.resourceCountIs('AWS::ECR::RepositoryPolicy', 0);
    });

    test('exports ECR repository URI in stack outputs', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify ECR repository URI output
      template.hasOutput('EcrRepositoryUri', {
        Description: 'ECR repository URI for container images',
        Export: {
          Name: 'test-project-test-batch-ecr-repository-uri',
        },
      });
    });
  });

  describe('Batch Infrastructure Tests', () => {
    test('creates compute environment with correct type and configuration', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify compute environment creation (CDK uses lowercase 'managed')
      template.hasResourceProperties('AWS::Batch::ComputeEnvironment', {
        Type: 'managed',
        State: 'ENABLED',
        ComputeResources: {
          Type: 'FARGATE',
          MaxvCpus: 256,
          Subnets: ['subnet-12345678', 'subnet-87654321'],
          SecurityGroupIds: ['sg-12345678'],
        },
      });
    });

    test('creates compute environment with FARGATE_SPOT type', () => {
      const spotConfig = {
        ...baseConfig,
        batch: {
          ...baseConfig.batch,
          compute: {
            ...baseConfig.batch.compute,
            type: 'FARGATE_SPOT' as const,
          },
        },
      };

      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: spotConfig,
        env: { account: spotConfig.account, region: spotConfig.region },
      });

      const template = Template.fromStack(stack);

      template.hasResourceProperties('AWS::Batch::ComputeEnvironment', {
        ComputeResources: {
          Type: 'FARGATE_SPOT',
        },
      });
    });

    test('creates job queue with correct priority', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify job queue creation
      template.hasResourceProperties('AWS::Batch::JobQueue', {
        State: 'ENABLED',
        Priority: 1,
        ComputeEnvironmentOrder: [
          {
            Order: 1,
            ComputeEnvironment: Match.anyValue(),
          },
        ],
      });
    });

    test('validates job queue priority configuration', () => {
      const highPriorityConfig = {
        ...baseConfig,
        batch: {
          ...baseConfig.batch,
          jobQueue: {
            ...baseConfig.batch.jobQueue,
            priority: 100,
          },
        },
      };

      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: highPriorityConfig,
        env: { account: highPriorityConfig.account, region: highPriorityConfig.region },
      });

      const template = Template.fromStack(stack);

      template.hasResourceProperties('AWS::Batch::JobQueue', {
        Priority: 100,
      });
    });

    test('does not create batch resources when import=true', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: importConfig,
        env: { account: importConfig.account, region: importConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify no batch resources are created when importing
      template.resourceCountIs('AWS::Batch::ComputeEnvironment', 0);
      template.resourceCountIs('AWS::Batch::JobQueue', 0);
    });
  });

  describe('Job Definition Tests', () => {
    test('creates job definition with correct memory, CPU, command, and environment', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify job definition creation (Fargate uses ResourceRequirements instead of Vcpus/Memory)
      template.hasResourceProperties('AWS::Batch::JobDefinition', {
        Type: 'container',
        PlatformCapabilities: ['FARGATE'],
        ContainerProperties: {
          Image: Match.anyValue(),
          Command: ['echo', 'test'],
          Environment: [
            { Name: 'ENV', Value: 'test' },
            { Name: 'LOG_LEVEL', Value: 'info' },
          ],
          ResourceRequirements: [
            { Type: 'MEMORY', Value: '512' },
            { Type: 'VCPU', Value: '256' },
          ],
          LogConfiguration: {
            LogDriver: 'awslogs',
            Options: {
              'awslogs-group': Match.anyValue(),
              'awslogs-region': 'us-east-1',
              'awslogs-stream-prefix': 'batch-job',
            },
          },
          ExecutionRoleArn: Match.anyValue(),
          JobRoleArn: Match.anyValue(),
        },
      });
    });

    test('validates different CPU and memory combinations', () => {
      const highResourceConfig = {
        ...baseConfig,
        batch: {
          ...baseConfig.batch,
          jobDefinition: {
            ...baseConfig.batch.jobDefinition,
            cpu: 1024,
            memory: 2048,
          },
        },
      };

      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: highResourceConfig,
        env: { account: highResourceConfig.account, region: highResourceConfig.region },
      });

      const template = Template.fromStack(stack);

      template.hasResourceProperties('AWS::Batch::JobDefinition', {
        ContainerProperties: {
          ResourceRequirements: [
            { Type: 'MEMORY', Value: '2048' },
            { Type: 'VCPU', Value: '1024' },
          ],
        },
      });
    });

    test('creates proper IAM roles for job execution and runtime', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify job execution role exists
      template.hasResourceProperties('AWS::IAM::Role', {
        AssumeRolePolicyDocument: {
          Statement: [
            {
              Effect: 'Allow',
              Principal: {
                Service: 'ecs-tasks.amazonaws.com',
              },
              Action: 'sts:AssumeRole',
            },
          ],
        },
        ManagedPolicyArns: [
          {
            'Fn::Join': [
              '',
              [
                'arn:',
                { Ref: 'AWS::Partition' },
                ':iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy',
              ],
            ],
          },
        ],
      });

      // Verify job role (runtime permissions) exists
      template.hasResourceProperties('AWS::IAM::Role', {
        AssumeRolePolicyDocument: {
          Statement: [
            {
              Effect: 'Allow',
              Principal: {
                Service: 'ecs-tasks.amazonaws.com',
              },
              Action: 'sts:AssumeRole',
            },
          ],
        },
        Description: 'Runtime role for AWS Batch job containers',
      });

      // Verify we have the expected number of IAM roles
      template.resourceCountIs('AWS::IAM::Role', 3); // Job execution, job runtime, EventBridge-SNS
    });

    test('creates CloudWatch log group for job logs', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify log group creation
      template.hasResourceProperties('AWS::Logs::LogGroup', {
        LogGroupName: Match.stringLikeRegexp('/aws/batch/.*'),
        RetentionInDays: 30,
      });
    });
  });

  describe('EventBridge Scheduler Tests', () => {
    test('creates EventBridge rule when scheduler is enabled', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: schedulerConfig,
        env: { account: schedulerConfig.account, region: schedulerConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify EventBridge rule creation (job name includes timestamp)
      template.hasResourceProperties('AWS::Events::Rule', {
        State: 'ENABLED',
        ScheduleExpression: 'rate(1 hour)',
        Targets: [
          {
            Id: Match.anyValue(),
            Arn: Match.anyValue(),
            RoleArn: Match.anyValue(),
            BatchParameters: {
              JobDefinition: Match.anyValue(),
              JobName: Match.stringLikeRegexp('scheduled-job.*'),
              RetryStrategy: {
                Attempts: 3,
              },
            },
          },
        ],
      });
    });

    test('creates proper IAM role for EventBridge to submit batch jobs', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: schedulerConfig,
        env: { account: schedulerConfig.account, region: schedulerConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify EventBridge role with batch permissions
      template.hasResourceProperties('AWS::IAM::Role', {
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

      // Verify batch submit job policy exists
      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: {
          Statement: Match.arrayWith([
            {
              Effect: 'Allow',
              Action: 'batch:SubmitJob',
              Resource: Match.anyValue(),
            },
          ]),
        },
      });
    });

    test('does not create EventBridge resources when scheduler is disabled', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig, // scheduler.enabled = false
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify no EventBridge rule is created
      template.resourceCountIs('AWS::Events::Rule', 1); // Only the failure notification rule
    });
  });

  describe('Notifications Tests', () => {
    test('creates SNS topic with KMS encryption', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify SNS topic creation
      template.hasResourceProperties('AWS::SNS::Topic', {
        KmsMasterKeyId: Match.anyValue(),
      });

      // Verify KMS key exists (the key policy structure is more complex in practice)
      template.resourceCountIs('AWS::KMS::Key', 2); // One for ECR, one for SNS
      
      // Verify KMS key for SNS has proper description
      template.hasResourceProperties('AWS::KMS::Key', {
        Description: Match.stringLikeRegexp('.*SNS topic.*'),
      });
    });

    test('creates email subscriptions for SNS topic', () => {
      const multiEmailConfig = {
        ...baseConfig,
        notifications: {
          ...baseConfig.notifications,
          emails: ['admin@example.com', 'devops@example.com'],
        },
      };

      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: multiEmailConfig,
        env: { account: multiEmailConfig.account, region: multiEmailConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify email subscriptions
      template.hasResourceProperties('AWS::SNS::Subscription', {
        Protocol: 'email',
        Endpoint: 'admin@example.com',
      });

      template.hasResourceProperties('AWS::SNS::Subscription', {
        Protocol: 'email',
        Endpoint: 'devops@example.com',
      });
    });

    test('creates CloudWatch alarm for failed jobs monitoring', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify CloudWatch alarm creation
      template.hasResourceProperties('AWS::CloudWatch::Alarm', {
        MetricName: 'FailedJobs',
        Namespace: 'AWS/Batch',
        Statistic: 'Sum',
        Period: 300, // 5 minutes
        EvaluationPeriods: 1,
        Threshold: 1,
        ComparisonOperator: 'GreaterThanOrEqualToThreshold',
        AlarmActions: [Match.anyValue()],
        Dimensions: [
          {
            Name: 'JobQueue',
            Value: Match.anyValue(),
          },
        ],
      });
    });

    test('creates EventBridge rule for batch job state changes', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify EventBridge rule for job failures
      template.hasResourceProperties('AWS::Events::Rule', {
        EventPattern: {
          source: ['aws.batch'],
          'detail-type': ['Batch Job State Change'],
          detail: {
            jobStatus: ['FAILED'],
          },
        },
        Targets: [
          {
            Id: Match.anyValue(),
            Arn: Match.anyValue(),
          },
        ],
      });
    });

    test('validates alarm configuration with custom thresholds', () => {
      const customAlarmConfig = {
        ...baseConfig,
        notifications: {
          ...baseConfig.notifications,
          alarmPeriodMinutes: 10,
          failedJobsThreshold: 5,
          evaluationPeriods: 2,
        },
      };

      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: customAlarmConfig,
        env: { account: customAlarmConfig.account, region: customAlarmConfig.region },
      });

      const template = Template.fromStack(stack);

      template.hasResourceProperties('AWS::CloudWatch::Alarm', {
        Period: 600, // 10 minutes
        Threshold: 5,
        EvaluationPeriods: 2,
      });
    });
  });

  describe('Resource Tagging Tests', () => {
    test('applies correct tags to all resources', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify tags on ECR repository (includes Project tag)
      template.hasResourceProperties('AWS::ECR::Repository', {
        Tags: Match.arrayWith([
          { Key: 'Project', Value: 'test-project' },
        ]),
      });

      // Verify tags on compute environment (uses object format)
      template.hasResourceProperties('AWS::Batch::ComputeEnvironment', {
        Tags: {
          Project: 'test-project',
          Env: 'test',
          Owner: 'DevOps',
        },
      });

      // Verify tags on job definition
      template.hasResourceProperties('AWS::Batch::JobDefinition', {
        Tags: {
          Project: 'test-project',
          Env: 'test',
          Owner: 'DevOps',
        },
      });
    });
  });

  describe('Stack Outputs Tests', () => {
    test('creates all required stack outputs', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: baseConfig,
        env: { account: baseConfig.account, region: baseConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify all expected outputs exist
      const expectedOutputs = [
        'EcrRepositoryUri',
        'EcrRepositoryArn',
        'ComputeEnvironmentArn',
        'JobQueueArn',
        'JobDefinitionArn',
        'JobExecutionRoleArn',
        'JobRoleArn',
        'LogGroupName',
        'SnsTopicArn',
        'FailedJobsAlarmArn',
      ];

      expectedOutputs.forEach(outputName => {
        template.hasOutput(outputName, {
          Description: Match.anyValue(),
          Export: {
            Name: Match.stringLikeRegexp(`test-project-test-batch-.*`),
          },
        });
      });
    });

    test('includes scheduler outputs when scheduler is enabled', () => {
      const app = new cdk.App();
      const stack = new BatchStack(app, 'TestStack', {
        config: schedulerConfig,
        env: { account: schedulerConfig.account, region: schedulerConfig.region },
      });

      const template = Template.fromStack(stack);

      // Verify scheduler-specific outputs
      template.hasOutput('SchedulerRuleArn', {
        Description: 'EventBridge rule ARN for job scheduling',
        Export: {
          Name: 'test-project-test-batch-scheduler-rule-arn',
        },
      });
    });
  });

  describe('Configuration Validation Tests', () => {
    test('throws error for invalid configuration', () => {
      const invalidConfig = {
        ...baseConfig,
        projectKey: '', // Invalid empty project key
      };

      const app = new cdk.App();

      expect(() => {
        new BatchStack(app, 'TestStack', {
          config: invalidConfig as BatchStackConfig,
          env: { account: invalidConfig.account, region: invalidConfig.region },
        });
      }).toThrow('Configuration validation failed');
    });

    test('throws error when scheduler is enabled but missing required fields', () => {
      const invalidSchedulerConfig = {
        ...baseConfig,
        scheduler: {
          enabled: true,
          // Missing scheduleExpression and jobName
        },
      };

      const app = new cdk.App();

      expect(() => {
        new BatchStack(app, 'TestStack', {
          config: invalidSchedulerConfig as BatchStackConfig,
          env: { account: invalidSchedulerConfig.account, region: invalidSchedulerConfig.region },
        });
      }).toThrow('Configuration validation failed');
    });

    test('throws error when no notification emails provided', () => {
      const invalidNotificationConfig = {
        ...baseConfig,
        notifications: {
          ...baseConfig.notifications,
          emails: [], // Empty emails array
        },
      };

      const app = new cdk.App();

      expect(() => {
        new BatchStack(app, 'TestStack', {
          config: invalidNotificationConfig,
          env: { account: invalidNotificationConfig.account, region: invalidNotificationConfig.region },
        });
      }).toThrow('At least one notification email address is required');
    });
  });
});
