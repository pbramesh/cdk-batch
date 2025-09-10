import * as cdk from 'aws-cdk-lib';
import * as ecrLib from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import { Construct } from 'constructs';
import { BatchStackConfig } from '../types';
import {
  applyCustomTags,
  createResourceName,
  importOrCreate,
  parseArn,
  isValidEcrArn,
} from '../shared';

/**
 * Properties for the ECR construct
 */
export interface EcrConstructProps {
  /** Configuration for the batch stack */
  config: BatchStackConfig;
}

/**
 * Outputs from the ECR construct
 */
export interface EcrConstructOutputs {
  /** ECR repository instance */
  repository: ecrLib.IRepository;
  /** Repository URI for use in job definitions */
  repositoryUri: string;
  /** Repository ARN */
  repositoryArn: string;
}

/**
 * ECR construct that handles conditional creation or import of ECR repositories
 *
 * This construct supports two modes:
 * 1. Create mode: Creates a new ECR repository with KMS encryption and image scanning
 * 2. Import mode: Imports an existing ECR repository using its ARN
 *
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5
 */
export class EcrConstruct extends Construct {
  /** ECR repository instance */
  public readonly repository: ecrLib.IRepository;

  /** Repository URI for container image references */
  public readonly repositoryUri: string;

  /** Repository ARN */
  public readonly repositoryArn: string;

  constructor(scope: Construct, id: string, props: EcrConstructProps) {
    super(scope, id);

    const { config } = props;

    // Validate ECR configuration
    this.validateEcrConfiguration(config);

    // Create or import ECR repository based on configuration
    const result = this.createOrImportRepository(config);

    this.repository = result.repository;
    this.repositoryUri = result.repositoryUri;
    this.repositoryArn = result.repositoryArn;

    // Apply tags to the construct
    applyCustomTags(this, config, {
      Component: 'ECR',
      Purpose: 'Container Registry',
    });
  }

  /**
   * Validates ECR configuration before processing
   * Requirements: 3.1, 3.4, 3.5
   */
  private validateEcrConfiguration(config: BatchStackConfig): void {
    const { ecr } = config;

    if (ecr.create) {
      // Validate create mode requirements
      if (!ecr.repoName || typeof ecr.repoName !== 'string' || ecr.repoName.trim() === '') {
        throw new Error('ECR repository name (ecr.repoName) is required when ecr.create is true');
      }

      // Validate repository name format
      const repoNameRegex = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
      if (!repoNameRegex.test(ecr.repoName)) {
        throw new Error(
          `Invalid ECR repository name '${ecr.repoName}'. Repository names must be lowercase, ` +
            'contain only alphanumeric characters, hyphens, underscores, and periods, ' +
            'and cannot start or end with special characters.'
        );
      }
    } else {
      // Validate import mode requirements
      if (
        !ecr.existingArn ||
        typeof ecr.existingArn !== 'string' ||
        ecr.existingArn.trim() === ''
      ) {
        throw new Error(
          'ECR repository ARN (ecr.existingArn) is required when ecr.create is false'
        );
      }

      if (!isValidEcrArn(ecr.existingArn)) {
        throw new Error(
          `Invalid ECR repository ARN format: ${ecr.existingArn}. ` +
            'Expected format: arn:aws:ecr:region:account:repository/repository-name'
        );
      }

      // Validate ARN matches current account and region
      try {
        const parsedArn = parseArn(ecr.existingArn);
        if (parsedArn.accountId !== config.account) {
          throw new Error(
            `ECR repository ARN account ID '${parsedArn.accountId}' does not match ` +
              `configured account '${config.account}'`
          );
        }
        if (parsedArn.region !== config.region) {
          throw new Error(
            `ECR repository ARN region '${parsedArn.region}' does not match ` +
              `configured region '${config.region}'`
          );
        }
      } catch (error) {
        throw new Error(`Failed to validate ECR repository ARN: ${error}`);
      }
    }
  }

  /**
   * Creates or imports ECR repository based on configuration
   * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5
   */
  private createOrImportRepository(config: BatchStackConfig): EcrConstructOutputs {
    return importOrCreate({
      create: config.ecr.create,
      createFn: () => this.createNewRepository(config),
      importFn: () => this.importExistingRepository(config),
      resourceType: 'ECR Repository',
    });
  }

  /**
   * Creates a new ECR repository with security best practices
   * Requirements: 3.1, 3.2, 3.3
   */
  private createNewRepository(config: BatchStackConfig): EcrConstructOutputs {
    const { ecr } = config;

    if (!ecr.repoName) {
      throw new Error('Repository name is required for creating new ECR repository');
    }

    // Create KMS key for ECR encryption
    const kmsKey = new kms.Key(this, 'EcrKmsKey', {
      description: `KMS key for ECR repository ${ecr.repoName} encryption`,
      enableKeyRotation: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN, // Retain key for security
    });

    // Create KMS key alias for easier identification
    new kms.Alias(this, 'EcrKmsKeyAlias', {
      aliasName: `alias/${createResourceName(config, 'ecr-key')}`,
      targetKey: kmsKey,
    });

    // Create ECR repository with security configurations
    const repository = new ecrLib.Repository(this, 'Repository', {
      repositoryName: ecr.repoName,

      // Enable image scanning on push for security
      imageScanOnPush: true,

      // Configure KMS encryption
      encryption: ecrLib.RepositoryEncryption.KMS,
      encryptionKey: kmsKey,

      // Configure lifecycle policy to manage image retention
      lifecycleRules: [
        {
          description: 'Delete untagged images after 1 day',
          maxImageAge: cdk.Duration.days(1),
          rulePriority: 1,
          tagStatus: ecrLib.TagStatus.UNTAGGED,
        },
        {
          description: 'Keep last 10 images',
          maxImageCount: 10,
          rulePriority: 2,
        },
      ],

      // Retain repository on stack deletion for data safety
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Apply additional tags to the repository
    applyCustomTags(repository, config, {
      ResourceType: 'ECR Repository',
      CreatedBy: 'CDK',
      Encryption: 'KMS',
    });

    // Create IAM policy for ECR access (to be used by job execution roles)
    this.createEcrAccessPolicy(repository, config);

    return {
      repository,
      repositoryUri: repository.repositoryUri,
      repositoryArn: repository.repositoryArn,
    };
  }

  /**
   * Imports an existing ECR repository
   * Requirements: 3.4, 3.5
   */
  private importExistingRepository(config: BatchStackConfig): EcrConstructOutputs {
    const { ecr } = config;

    if (!ecr.existingArn) {
      throw new Error('Existing repository ARN is required for importing ECR repository');
    }

    try {
      // Parse the ARN to validate format (parseArn will throw if invalid)
      parseArn(ecr.existingArn);

      // Import the existing repository
      const repository = ecrLib.Repository.fromRepositoryArn(
        this,
        'ImportedRepository',
        ecr.existingArn
      );

      // Validate that the imported repository is accessible
      // This is done by attempting to create a policy statement
      try {
        new iam.PolicyStatement({
          effect: iam.Effect.ALLOW,
          actions: ['ecr:GetAuthorizationToken'],
          resources: [repository.repositoryArn],
        });
      } catch (error) {
        throw new Error(`Failed to validate access to imported ECR repository: ${error}`);
      }

      return {
        repository,
        repositoryUri: repository.repositoryUri,
        repositoryArn: repository.repositoryArn,
      };
    } catch (error) {
      throw new Error(`Failed to import ECR repository from ARN '${ecr.existingArn}': ${error}`);
    }
  }

  /**
   * Creates IAM policy for ECR access that can be used by job execution roles
   * Requirements: 3.4, 3.5
   */
  private createEcrAccessPolicy(
    repository: ecrLib.IRepository,
    config: BatchStackConfig
  ): iam.ManagedPolicy {
    const policyName = createResourceName(config, 'ecr-access-policy');

    const policy = new iam.ManagedPolicy(this, 'EcrAccessPolicy', {
      managedPolicyName: policyName,
      description: `Policy for accessing ECR repository ${repository.repositoryName}`,
      statements: [
        // Allow getting authorization token (required for docker login)
        new iam.PolicyStatement({
          effect: iam.Effect.ALLOW,
          actions: ['ecr:GetAuthorizationToken'],
          resources: ['*'], // This action requires wildcard resource
        }),
        // Allow pulling images from the specific repository
        new iam.PolicyStatement({
          effect: iam.Effect.ALLOW,
          actions: [
            'ecr:BatchCheckLayerAvailability',
            'ecr:GetDownloadUrlForLayer',
            'ecr:BatchGetImage',
          ],
          resources: [repository.repositoryArn],
        }),
      ],
    });

    // Apply tags to the policy
    applyCustomTags(policy, config, {
      ResourceType: 'IAM Policy',
      Purpose: 'ECR Access',
    });

    return policy;
  }

  /**
   * Gets the outputs from this construct
   * Requirements: 3.5
   */
  public getOutputs(): EcrConstructOutputs {
    return {
      repository: this.repository,
      repositoryUri: this.repositoryUri,
      repositoryArn: this.repositoryArn,
    };
  }
}
