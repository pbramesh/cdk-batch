# Requirements Document

## Introduction

This feature involves creating a reusable TypeScript CDK project for AWS Batch that provides flexible infrastructure management with optional ECR repositories, shared compute environments and job queues, EventBridge scheduling, and comprehensive failure notifications. The solution must be highly configurable, follow AWS best practices for security and tagging, and support both creation and import of existing resources.

## Requirements

### Requirement 1

**User Story:** As a DevOps engineer, I want a configurable CDK project structure with proper tooling, so that I can maintain code quality and deploy reliably across environments.

#### Acceptance Criteria

1. WHEN the project is initialized THEN the system SHALL include CDK v2 with TypeScript support
2. WHEN the project is set up THEN the system SHALL include Node 18+ compatibility
3. WHEN code quality checks run THEN the system SHALL use ESLint and Prettier with proper configurations
4. WHEN cdk-nag analysis runs THEN the system SHALL pass without high or medium findings
5. WHEN suppressions are needed THEN the system SHALL document all suppressions with explanations
6. WHEN the project builds THEN the system SHALL provide npm scripts for build, lint, test, synth, and deploy

### Requirement 2

**User Story:** As a DevOps engineer, I want environment-based configuration loading, so that I can deploy the same stack across different environments with different settings.

#### Acceptance Criteria

1. WHEN configuration is loaded THEN the system SHALL read from config/<env>.json files
2. WHEN the CDK app starts THEN the system SHALL accept -c env=<environment> CLI flag
3. WHEN configuration is processed THEN the system SHALL provide strongly-typed configuration props
4. WHEN stack naming occurs THEN the system SHALL use format ${projectKey}-${envName}-batch
5. WHEN account/region resolution happens THEN the system SHALL resolve from configuration context

### Requirement 3

**User Story:** As a DevOps engineer, I want optional ECR repository management, so that I can either create new repositories or use existing ones for container images.

#### Acceptance Criteria

1. WHEN ecr.create is true THEN the system SHALL create a new ECR repository with the specified name
2. WHEN ECR repository is created THEN the system SHALL enable image scanning on push
3. WHEN ECR repository is created THEN the system SHALL use KMS encryption
4. WHEN ecr.create is false AND existingArn is provided THEN the system SHALL import existing repository
5. WHEN ECR is configured THEN the system SHALL export repository URI for job definitions

### Requirement 4

**User Story:** As a DevOps engineer, I want shared Batch compute environments and job queues with import-or-create functionality, so that I can reuse infrastructure across multiple projects while maintaining isolation.

#### Acceptance Criteria

1. WHEN batch.compute.create is true THEN the system SHALL create ComputeEnvironment with FARGATE or FARGATE_SPOT
2. WHEN compute environment is created THEN the system SHALL configure maxvCpus, VPC subnets, and security groups
3. WHEN batch.compute.create is false THEN the system SHALL import existing compute environment by ARN
4. WHEN batch.jobQueue.create is true THEN the system SHALL create JobQueue with configurable priority
5. WHEN job queue is created THEN the system SHALL attach compute environment with order=1
6. WHEN batch.jobQueue.create is false THEN the system SHALL import existing job queue by ARN

### Requirement 5

**User Story:** As a DevOps engineer, I want properly configured job definitions with least-privilege IAM, so that my batch jobs can run securely with only necessary permissions.

#### Acceptance Criteria

1. WHEN job definition is created THEN the system SHALL use EcsJobDefinition with Fargate platform
2. WHEN container configuration is set THEN the system SHALL use image from ECR repo with configurable CPU/memory
3. WHEN job definition is created THEN the system SHALL configure awslogs log driver with dedicated log group
4. WHEN IAM roles are created THEN the system SHALL create separate Job Role and Execution Role
5. WHEN Job Role is created THEN the system SHALL provide basic CloudWatch Logs permissions
6. WHEN Execution Role is created THEN the system SHALL provide ECR pull and logs permissions

### Requirement 6

**User Story:** As a DevOps engineer, I want optional EventBridge scheduling, so that I can automatically trigger batch jobs on a schedule.

#### Acceptance Criteria

1. WHEN scheduler.enabled is true THEN the system SHALL create EventBridge Rule with schedule expression
2. WHEN EventBridge rule is created THEN the system SHALL add Batch Job target with proper configuration
3. WHEN job scheduling is configured THEN the system SHALL set jobQueue, jobDefinition, jobName, and retry attempts
4. WHEN EventBridge permissions are set THEN the system SHALL create IAM role for batch:SubmitJob
5. WHEN IAM role is created THEN the system SHALL scope permissions to specific jobQueue and jobDefinition ARNs

### Requirement 7

**User Story:** As a DevOps engineer, I want comprehensive failure notifications, so that I can quickly respond to batch job failures through multiple monitoring channels.

#### Acceptance Criteria

1. WHEN SNS topic is created THEN the system SHALL use KMS encryption by default
2. WHEN email notifications are configured THEN the system SHALL subscribe provided email addresses
3. WHEN batch job fails THEN the system SHALL trigger EventBridge rule for "Batch Job State Change" with status=FAILED
4. WHEN EventBridge failure rule triggers THEN the system SHALL send notification to SNS topic
5. WHEN CloudWatch alarm is created THEN the system SHALL monitor AWS/Batch::JobsFailed metric
6. WHEN alarm threshold is breached THEN the system SHALL send notification to SNS topic
7. WHEN alarm is configured THEN the system SHALL use configurable period, threshold, and evaluation periods

### Requirement 8

**User Story:** As a DevOps engineer, I want proper resource tagging and compliance, so that I can maintain governance and cost tracking across all AWS resources.

#### Acceptance Criteria

1. WHEN resources are created THEN the system SHALL tag with Project={projectKey}
2. WHEN resources are created THEN the system SHALL tag with Env={envName}
3. WHEN resources are created THEN the system SHALL tag with Owner=DevOps
4. WHEN cdk-nag runs THEN the system SHALL pass all security checks
5. WHEN suppressions are needed THEN the system SHALL document reasons for each suppression

### Requirement 9

**User Story:** As a DevOps engineer, I want comprehensive testing and validation, so that I can ensure the infrastructure works correctly before deployment.

#### Acceptance Criteria

1. WHEN unit tests run THEN the system SHALL use aws-cdk-lib/assertions for CDK testing
2. WHEN ECR configuration changes THEN the system SHALL assert conditional presence of ECR repository
3. WHEN Batch configuration is tested THEN the system SHALL verify ComputeEnvironment type and JobQueue priority
4. WHEN job definition is tested THEN the system SHALL assert memory, CPU, command, and environment variables
5. WHEN notifications are tested THEN the system SHALL verify SNS topic, alarms, and EventBridge rules exist
6. WHEN synthesis is tested THEN the system SHALL include smoke test for successful cdk synth

### Requirement 10

**User Story:** As a DevOps engineer, I want clear documentation and deployment procedures, so that other team members can understand and use the infrastructure.

#### Acceptance Criteria

1. WHEN documentation is provided THEN the system SHALL include setup instructions for npm install and build
2. WHEN deployment guide is created THEN the system SHALL document cdk bootstrap and deploy commands
3. WHEN import functionality is documented THEN the system SHALL explain how to use existing resources
4. WHEN configuration examples are provided THEN the system SHALL include sample config files
5. WHEN troubleshooting is documented THEN the system SHALL provide common deployment scenarios
