import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { EcrConstruct } from '../lib/constructs/ecr';
import { BatchStackConfig } from '../lib/types';

describe('EcrConstruct', () => {
  let app: cdk.App;
  let stack: cdk.Stack;
  let config: BatchStackConfig;

  beforeEach(() => {
    app = new cdk.App();
    stack = new cdk.Stack(app, 'TestStack');
    config = {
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
          environment: {},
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
  });

  test('creates ECR repository when create mode is enabled', () => {
    // Arrange
    config.ecr.create = true;
    config.ecr.repoName = 'test-repository';

    // Act
    const ecrConstruct = new EcrConstruct(stack, 'TestEcr', { config });
    const template = Template.fromStack(stack);

    // Assert
    template.hasResourceProperties('AWS::ECR::Repository', {
      RepositoryName: 'test-repository',
      ImageScanningConfiguration: {
        ScanOnPush: true,
      },
      EncryptionConfiguration: {
        EncryptionType: 'KMS',
      },
    });

    // Verify KMS key is created
    template.hasResourceProperties('AWS::KMS::Key', {
      Description: 'KMS key for ECR repository test-repository encryption',
      EnableKeyRotation: true,
    });

    // Verify outputs are available
    expect(ecrConstruct.repository).toBeDefined();
    expect(ecrConstruct.repositoryUri).toBeDefined();
    expect(ecrConstruct.repositoryArn).toBeDefined();
  });

  test('imports existing ECR repository when import mode is enabled', () => {
    // Arrange
    config.ecr.create = false;
    config.ecr.existingArn = 'arn:aws:ecr:us-east-1:123456789012:repository/existing-repo';

    // Act
    const ecrConstruct = new EcrConstruct(stack, 'TestEcr', { config });

    // Assert - No ECR repository should be created
    const template = Template.fromStack(stack);
    template.resourceCountIs('AWS::ECR::Repository', 0);

    // Verify outputs are available
    expect(ecrConstruct.repository).toBeDefined();
    expect(ecrConstruct.repositoryUri).toBeDefined();
    expect(ecrConstruct.repositoryArn).toBeDefined();
  });

  test('creates IAM policy for ECR access when creating repository', () => {
    // Arrange
    config.ecr.create = true;
    config.ecr.repoName = 'test-repository';

    // Act
    new EcrConstruct(stack, 'TestEcr', { config });
    const template = Template.fromStack(stack);

    // Assert
    template.hasResourceProperties('AWS::IAM::ManagedPolicy', {
      ManagedPolicyName: 'test-project-test-ecr-access-policy',
      PolicyDocument: {
        Statement: [
          {
            Effect: 'Allow',
            Action: 'ecr:GetAuthorizationToken',
            Resource: '*',
          },
          {
            Effect: 'Allow',
            Action: [
              'ecr:BatchCheckLayerAvailability',
              'ecr:GetDownloadUrlForLayer',
              'ecr:BatchGetImage',
            ],
          },
        ],
      },
    });
  });

  test('applies correct tags to resources', () => {
    // Arrange
    config.ecr.create = true;
    config.ecr.repoName = 'test-repository';

    // Act
    new EcrConstruct(stack, 'TestEcr', { config });

    // Assert - Check that tags are applied (order may vary)
    const template = Template.fromStack(stack);

    // Check for specific tags individually since order may vary
    template.hasResourceProperties('AWS::ECR::Repository', {
      RepositoryName: 'test-repository',
    });

    // Verify that all expected tags are present
    const resources = template.findResources('AWS::ECR::Repository');
    const repository = Object.values(resources)[0] as any;
    const tags = repository.Properties.Tags;

    expect(tags).toContainEqual({ Key: 'Project', Value: 'test-project' });
    expect(tags).toContainEqual({ Key: 'Env', Value: 'test' });
    expect(tags).toContainEqual({ Key: 'Owner', Value: 'DevOps' });
    expect(tags).toContainEqual({ Key: 'Component', Value: 'ECR' });
    expect(tags).toContainEqual({ Key: 'Purpose', Value: 'Container Registry' });
  });

  test('throws error when create mode is enabled but repository name is missing', () => {
    // Arrange
    config.ecr.create = true;
    config.ecr.repoName = undefined;

    // Act & Assert
    expect(() => {
      new EcrConstruct(stack, 'TestEcr', { config });
    }).toThrow('ECR repository name (ecr.repoName) is required when ecr.create is true');
  });

  test('throws error when import mode is enabled but ARN is missing', () => {
    // Arrange
    config.ecr.create = false;
    config.ecr.existingArn = undefined;

    // Act & Assert
    expect(() => {
      new EcrConstruct(stack, 'TestEcr', { config });
    }).toThrow('ECR repository ARN (ecr.existingArn) is required when ecr.create is false');
  });

  test('throws error when import mode is enabled but ARN is invalid', () => {
    // Arrange
    config.ecr.create = false;
    config.ecr.existingArn = 'invalid-arn';

    // Act & Assert
    expect(() => {
      new EcrConstruct(stack, 'TestEcr', { config });
    }).toThrow('Invalid ECR repository ARN format: invalid-arn');
  });

  test('throws error when import ARN has wrong account ID', () => {
    // Arrange
    config.ecr.create = false;
    config.ecr.existingArn = 'arn:aws:ecr:us-east-1:999999999999:repository/test-repo';

    // Act & Assert
    expect(() => {
      new EcrConstruct(stack, 'TestEcr', { config });
    }).toThrow(
      "ECR repository ARN account ID '999999999999' does not match configured account '123456789012'"
    );
  });

  test('throws error when import ARN has wrong region', () => {
    // Arrange
    config.ecr.create = false;
    config.ecr.existingArn = 'arn:aws:ecr:us-west-2:123456789012:repository/test-repo';

    // Act & Assert
    expect(() => {
      new EcrConstruct(stack, 'TestEcr', { config });
    }).toThrow(
      "ECR repository ARN region 'us-west-2' does not match configured region 'us-east-1'"
    );
  });

  test('validates repository name format', () => {
    // Arrange
    config.ecr.create = true;
    config.ecr.repoName = 'Invalid-Repo-Name!';

    // Act & Assert
    expect(() => {
      new EcrConstruct(stack, 'TestEcr', { config });
    }).toThrow(/Invalid ECR repository name/);
  });
});
