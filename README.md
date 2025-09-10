# AWS Batch CDK Stack

A reusable TypeScript CDK project for AWS Batch infrastructure with flexible configuration and optional resource management. This stack provides a complete AWS Batch solution with ECR repositories, compute environments, job queues, job definitions, EventBridge scheduling, and comprehensive failure notifications.

## Features

- **Flexible Resource Management**: Create new resources or import existing ones
- **Environment-Based Configuration**: JSON-based configuration per environment
- **Security Compliance**: Built-in cdk-nag integration for security validation
- **Comprehensive Testing**: Unit tests with CDK assertions
- **Monitoring & Notifications**: SNS notifications and CloudWatch alarms for job failures
- **Optional Scheduling**: EventBridge-based job scheduling
- **TypeScript Support**: Full type safety and IntelliSense support

## Prerequisites

- **Node.js 18+** - Required for CDK v2 compatibility
- **AWS CLI** - Configured with appropriate credentials
- **CDK CLI** - Install globally: `npm install -g aws-cdk`
- **AWS Account** - With appropriate permissions for Batch, ECR, VPC, IAM, SNS, EventBridge, and CloudWatch

## Quick Start

### 1. Installation

```bash
# Clone or download the project
git clone <repository-url>
cd aws-batch-cdk-stack

# Install dependencies
npm install

# Build the project
npm run build
```

### 2. Configuration

Create your environment-specific configuration file:

```bash
# Copy the example configuration
cp config/dev.json config/my-env.json

# Edit the configuration file with your settings
# See Configuration section below for details
```

### 3. CDK Bootstrap (First Time Only)

```bash
# Bootstrap CDK in your AWS account/region
cdk bootstrap aws://ACCOUNT-NUMBER/REGION

# Example:
cdk bootstrap aws://123456789012/us-east-1
```

### 4. Deploy

```bash
# Synthesize and review the CloudFormation template
npm run synth -- -c env=my-env

# Deploy the stack
npm run deploy -- -c env=my-env
```

## Available Scripts

### Build and Development

```bash
npm run build          # Compile TypeScript
npm run watch          # Watch mode compilation
npm run test           # Run all Jest tests
npm run test:watch     # Run tests in watch mode
```

### Code Quality

```bash
npm run lint           # Run ESLint
npm run lint:fix       # Run ESLint with auto-fix
npm run format         # Format code with Prettier
npm run format:check   # Check code formatting
```

### CDK Operations

```bash
npm run synth -- -c env=<environment>    # Synthesize CloudFormation template
npm run deploy -- -c env=<environment>   # Deploy stack
npm run diff -- -c env=<environment>     # Show differences
npm run destroy -- -c env=<environment>  # Destroy stack
```

### Examples

```bash
# Development environment
npm run synth -- -c env=dev
npm run deploy -- -c env=dev

# Production environment
npm run deploy -- -c env=prod

# Show what will change before deploying
npm run diff -- -c env=prod
```

## Configuration

### Configuration File Structure

Create environment-specific JSON files in the `config/` directory:

- `config/dev.json` - Development environment
- `config/staging.json` - Staging environment  
- `config/prod.json` - Production environment

### Complete Configuration Example

```json
{
  "projectKey": "my-project",
  "envName": "dev",
  "account": "123456789012",
  "region": "us-east-1",

  "ecr": {
    "create": true,
    "repoName": "my-project-batch-jobs"
  },

  "batch": {
    "compute": {
      "create": true,
      "type": "FARGATE",
      "maxvCpus": 256,
      "vpcId": "vpc-0123456789abcdef0",
      "subnetIds": ["subnet-0123456789abcdef0", "subnet-0123456789abcdef1"],
      "securityGroupIds": ["sg-0123456789abcdef0"]
    },
    "jobQueue": {
      "create": true,
      "priority": 1
    },
    "jobDefinition": {
      "name": "my-batch-job",
      "cpu": 256,
      "memory": 512,
      "command": ["echo", "Hello World"],
      "environment": {
        "ENV": "dev",
        "LOG_LEVEL": "info"
      }
    }
  },

  "scheduler": {
    "enabled": false
  },

  "notifications": {
    "emails": ["devops@example.com"],
    "alarmPeriodMinutes": 5,
    "failedJobsThreshold": 1
  }
}
```

### Configuration Options

#### Core Settings

- `projectKey`: Unique identifier for your project (used in resource naming)
- `envName`: Environment name (dev, staging, prod, etc.)
- `account`: AWS account ID
- `region`: AWS region

#### ECR Configuration

**Create New Repository:**
```json
"ecr": {
  "create": true,
  "repoName": "my-batch-jobs"
}
```

**Use Existing Repository:**
```json
"ecr": {
  "create": false,
  "existingArn": "arn:aws:ecr:us-east-1:123456789012:repository/existing-repo"
}
```

#### Batch Configuration

**Compute Environment Options:**
- `type`: "FARGATE" or "FARGATE_SPOT"
- `maxvCpus`: Maximum vCPUs (adjust based on workload)
- `vpcId`: VPC ID for compute environment
- `subnetIds`: Array of private subnet IDs (recommended)
- `securityGroupIds`: Array of security group IDs

**Job Definition CPU/Memory Combinations:**
- 256 CPU: 512-2048 MiB memory
- 512 CPU: 1024-4096 MiB memory  
- 1024 CPU: 2048-8192 MiB memory
- 2048 CPU: 4096-16384 MiB memory
- 4096 CPU: 8192-30720 MiB memory

#### Scheduler Configuration (Optional)

```json
"scheduler": {
  "enabled": true,
  "scheduleExpression": "rate(1 hour)",
  "jobName": "scheduled-job",
  "retryAttempts": 3
}
```

**Schedule Expression Examples:**
- `"rate(5 minutes)"` - Every 5 minutes
- `"rate(1 hour)"` - Every hour
- `"rate(1 day)"` - Daily
- `"cron(0 12 * * ? *)"` - Daily at noon UTC
- `"cron(0 2 * * ? *)"` - Daily at 2 AM UTC

## Import vs. Create Scenarios

### Scenario 1: Create All New Resources

Use this when setting up a completely new Batch environment:

```json
{
  "ecr": {
    "create": true,
    "repoName": "my-new-batch-jobs"
  },
  "batch": {
    "compute": {
      "create": true,
      "type": "FARGATE",
      "maxvCpus": 256,
      "vpcId": "vpc-12345",
      "subnetIds": ["subnet-12345", "subnet-67890"],
      "securityGroupIds": ["sg-12345"]
    },
    "jobQueue": {
      "create": true,
      "priority": 1
    }
  }
}
```

### Scenario 2: Use Existing ECR Repository

Use this when you already have container images in an existing ECR repository:

```json
{
  "ecr": {
    "create": false,
    "existingArn": "arn:aws:ecr:us-east-1:123456789012:repository/existing-repo"
  },
  "batch": {
    "compute": { "create": true, ... },
    "jobQueue": { "create": true, ... }
  }
}
```

### Scenario 3: Use Existing Batch Infrastructure

Use this when you want to share Batch compute environments and job queues across multiple projects:

```json
{
  "ecr": { "create": true, ... },
  "batch": {
    "compute": {
      "create": false,
      "existingArn": "arn:aws:batch:us-east-1:123456789012:compute-environment/shared-compute"
    },
    "jobQueue": {
      "create": false,
      "existingArn": "arn:aws:batch:us-east-1:123456789012:job-queue/shared-queue"
    }
  }
}
```

### Scenario 4: Import All Existing Resources

Use this when you want to add job definitions and monitoring to existing Batch infrastructure:

```json
{
  "ecr": {
    "create": false,
    "existingArn": "arn:aws:ecr:us-east-1:123456789012:repository/existing-repo"
  },
  "batch": {
    "compute": {
      "create": false,
      "existingArn": "arn:aws:batch:us-east-1:123456789012:compute-environment/existing-compute"
    },
    "jobQueue": {
      "create": false,
      "existingArn": "arn:aws:batch:us-east-1:123456789012:job-queue/existing-queue"
    }
  }
}
```

## Using Existing Resources

### Finding Resource ARNs

**ECR Repository ARN:**
```bash
aws ecr describe-repositories --repository-names my-repo --query 'repositories[0].repositoryArn'
```

**Batch Compute Environment ARN:**
```bash
aws batch describe-compute-environments --compute-environments my-compute-env --query 'computeEnvironments[0].computeEnvironmentArn'
```

**Batch Job Queue ARN:**
```bash
aws batch describe-job-queues --job-queues my-job-queue --query 'jobQueues[0].jobQueueArn'
```

### Validation

The stack validates that imported resources exist and are accessible. If validation fails, check:

1. **Permissions**: Ensure your AWS credentials have read access to the resources
2. **Region**: Verify the resource exists in the specified region
3. **ARN Format**: Double-check the ARN format and spelling

## CDK Bootstrap and Deployment

### First-Time Setup

```bash
# 1. Bootstrap CDK (one time per account/region)
cdk bootstrap aws://123456789012/us-east-1

# 2. Verify bootstrap
aws cloudformation describe-stacks --stack-name CDKToolkit
```

### Deployment Commands

```bash
# Basic deployment
cdk deploy --context env=dev

# Deploy with approval bypass (use carefully)
cdk deploy --context env=dev --require-approval never

# Deploy with specific profile
cdk deploy --context env=dev --profile my-aws-profile

# Deploy to specific account/region
cdk deploy --context env=dev --context account=123456789012 --context region=us-west-2
```

### Stack Naming

Stacks are automatically named using the pattern: `${projectKey}-${envName}-batch`

Examples:
- `my-project-dev-batch`
- `my-project-prod-batch`

## Project Structure

```
aws-batch-cdk-stack/
├── bin/
│   └── app.ts                    # CDK app entry point
├── lib/
│   ├── batch-stack.ts           # Main stack orchestrator
│   ├── constructs/
│   │   ├── ecr.ts              # ECR repository construct
│   │   ├── batch.ts            # Batch compute/queue/job constructs
│   │   ├── scheduler.ts        # EventBridge scheduling construct
│   │   └── notifications.ts    # SNS and monitoring construct
│   ├── shared.ts               # Utility functions
│   └── types.ts                # TypeScript interfaces
├── config/
│   ├── dev.json                # Development configuration
│   ├── prod.json               # Production configuration
│   └── test.json               # Test configuration
├── test/
│   ├── batch-stack.test.ts     # Main stack tests
│   ├── ecr-construct.test.ts   # ECR construct tests
│   ├── notifications-construct.test.ts
│   ├── scheduler-construct.test.ts
│   └── cdk-nag-compliance.test.ts
├── cdk.json                    # CDK configuration
├── package.json                # Dependencies and scripts
├── tsconfig.json              # TypeScript configuration
├── jest.config.js             # Jest test configuration
├── .eslintrc.json             # ESLint configuration
└── README.md                  # This documentation
```

## Testing

### Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run specific test file
npm test -- batch-stack.test.ts

# Run tests with coverage
npm test -- --coverage
```

### Test Categories

1. **Unit Tests**: Test individual constructs and their configurations
2. **Integration Tests**: Test stack synthesis and resource creation
3. **Compliance Tests**: cdk-nag security validation
4. **Smoke Tests**: Basic functionality verification

## Troubleshooting

### Common Deployment Issues

#### 1. CDK Bootstrap Not Found

**Error:** `Need to perform AWS CDK bootstrap`

**Solution:**
```bash
cdk bootstrap aws://ACCOUNT-NUMBER/REGION
```

#### 2. Insufficient Permissions

**Error:** `User: arn:aws:iam::123456789012:user/username is not authorized to perform: batch:CreateComputeEnvironment`

**Solution:** Ensure your AWS credentials have the following permissions:
- `batch:*`
- `ec2:*` (for VPC resources)
- `iam:*` (for role creation)
- `ecr:*`
- `sns:*`
- `events:*`
- `logs:*`
- `cloudformation:*`

#### 3. VPC/Subnet Not Found

**Error:** `Subnet subnet-12345 does not exist`

**Solution:**
1. Verify the VPC and subnet IDs in your configuration
2. Ensure they exist in the correct region
3. Check that subnets are in the same VPC

```bash
# List VPCs
aws ec2 describe-vpcs --query 'Vpcs[*].[VpcId,Tags[?Key==`Name`].Value|[0]]'

# List subnets in a VPC
aws ec2 describe-subnets --filters "Name=vpc-id,Values=vpc-12345" --query 'Subnets[*].[SubnetId,AvailabilityZone,CidrBlock]'
```

#### 4. ECR Repository Already Exists

**Error:** `Repository with name 'my-repo' already exists`

**Solution:** Either:
1. Use a different repository name in your configuration
2. Switch to import mode and use the existing repository ARN

#### 5. Stack Already Exists

**Error:** `Stack my-project-dev-batch already exists`

**Solution:**
```bash
# Check existing stack
aws cloudformation describe-stacks --stack-name my-project-dev-batch

# Update existing stack
cdk deploy --context env=dev

# Or destroy and recreate
cdk destroy --context env=dev
cdk deploy --context env=dev
```

#### 6. Configuration Validation Errors

**Error:** `Configuration validation failed`

**Solution:**
1. Check JSON syntax in your configuration file
2. Verify all required fields are present
3. Ensure CPU/memory combinations are valid
4. Validate ARN formats for imported resources

### Debugging Tips

#### 1. Enable CDK Debug Logging

```bash
export CDK_DEBUG=true
cdk synth --context env=dev
```

#### 2. Validate Configuration

```bash
# Test configuration loading
node -e "console.log(JSON.stringify(require('./config/dev.json'), null, 2))"
```

#### 3. Check CloudFormation Events

```bash
# Monitor stack events during deployment
aws cloudformation describe-stack-events --stack-name my-project-dev-batch --query 'StackEvents[*].[Timestamp,ResourceStatus,ResourceType,LogicalResourceId]' --output table
```

#### 4. Synthesize Template for Review

```bash
# Generate CloudFormation template
cdk synth --context env=dev > template.yaml

# Review the generated template
cat template.yaml
```

### Getting Help

1. **Check AWS CloudFormation Console**: View stack events and error details
2. **Review CloudWatch Logs**: Check for application-specific errors
3. **CDK Documentation**: https://docs.aws.amazon.com/cdk/
4. **AWS Batch Documentation**: https://docs.aws.amazon.com/batch/

## Security and Compliance

### Built-in Security Features

- **IAM Least Privilege**: Separate execution and job roles with minimal permissions
- **KMS Encryption**: SNS topics and ECR repositories use KMS encryption
- **VPC Integration**: Compute environments deployed in private subnets
- **Security Groups**: Configurable security group restrictions
- **cdk-nag Integration**: Automated security compliance checking

### Security Best Practices

1. **Use Private Subnets**: Deploy compute environments in private subnets
2. **Restrict Security Groups**: Limit ingress/egress rules to necessary traffic
3. **Rotate Credentials**: Use IAM roles instead of long-term access keys
4. **Monitor Access**: Enable CloudTrail for API call logging
5. **Encrypt Data**: Use KMS encryption for sensitive data

### Compliance Validation

```bash
# Run cdk-nag compliance tests
npm test -- cdk-nag-compliance.test.ts

# Check for security findings
npm run synth -- --context env=dev | grep -i "warning\|error"
```

## Development and Contributing

### Development Setup

```bash
# Install dependencies
npm install

# Set up pre-commit hooks (optional)
npm run lint:fix
npm run format

# Run tests before committing
npm test
```

### Code Quality Standards

- **TypeScript**: Strict type checking enabled
- **ESLint**: Enforced code style and best practices  
- **Prettier**: Consistent code formatting
- **Jest**: Comprehensive test coverage
- **cdk-nag**: Security compliance validation

### Making Changes

1. Create feature branch
2. Make changes with tests
3. Run `npm run lint:fix` and `npm run format`
4. Run `npm test` to ensure all tests pass
5. Test deployment in development environment
6. Submit pull request

## Additional Documentation

- **[Deployment Guide](./DEPLOYMENT.md)**: Comprehensive deployment instructions and CI/CD integration
- **[Troubleshooting Guide](./TROUBLESHOOTING.md)**: Common issues and solutions
- **Configuration Examples**:
  - `config/dev.json` - Development environment with detailed comments
  - `config/prod.json` - Production environment example
  - `config/staging.json` - Staging environment example
  - `config/example-minimal.json` - Minimal setup for quick start
  - `config/example-import-all.json` - Using all existing resources

This project uses TypeScript, CDK v2, and follows AWS best practices for infrastructure as code.
