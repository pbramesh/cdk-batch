# AWS Batch CDK Stack - Deployment Guide

This guide provides step-by-step instructions for deploying the AWS Batch CDK Stack across different environments.

## Table of Contents

- [Prerequisites](#prerequisites)
- [Initial Setup](#initial-setup)
- [Environment Configuration](#environment-configuration)
- [Deployment Process](#deployment-process)
- [Post-Deployment Verification](#post-deployment-verification)
- [Environment-Specific Deployments](#environment-specific-deployments)
- [CI/CD Integration](#cicd-integration)
- [Rollback Procedures](#rollback-procedures)

## Prerequisites

### Required Tools

1. **Node.js 18+**
   ```bash
   node --version  # Should be 18.0.0 or higher
   ```

2. **AWS CLI v2**
   ```bash
   aws --version
   aws configure list  # Verify configuration
   ```

3. **CDK CLI**
   ```bash
   npm install -g aws-cdk
   cdk --version  # Should be 2.100.0 or higher
   ```

### AWS Account Setup

1. **Account Access**: Ensure you have programmatic access to your AWS account
2. **Permissions**: Your user/role needs permissions for:
   - AWS Batch
   - Amazon ECR
   - Amazon VPC (EC2)
   - AWS IAM
   - Amazon SNS
   - Amazon EventBridge
   - Amazon CloudWatch
   - AWS CloudFormation

3. **VPC Requirements**: You need an existing VPC with:
   - At least 2 private subnets in different AZs (recommended)
   - NAT Gateway or NAT Instance for internet access
   - Security groups configured appropriately

## Initial Setup

### 1. Project Setup

```bash
# Clone or download the project
git clone <repository-url>
cd aws-batch-cdk-stack

# Install dependencies
npm install

# Build the project
npm run build

# Run tests to verify setup
npm test
```

### 2. CDK Bootstrap (One-time per account/region)

```bash
# Bootstrap CDK in your target account/region
cdk bootstrap aws://ACCOUNT-ID/REGION

# Example:
cdk bootstrap aws://123456789012/us-east-1

# Verify bootstrap
aws cloudformation describe-stacks --stack-name CDKToolkit
```

### 3. Gather Required Information

Before configuring, collect:

```bash
# Your AWS Account ID
aws sts get-caller-identity --query Account --output text

# Available VPCs
aws ec2 describe-vpcs --query 'Vpcs[*].[VpcId,Tags[?Key==`Name`].Value|[0],State]' --output table

# Subnets in your VPC (replace vpc-12345 with your VPC ID)
aws ec2 describe-subnets --filters "Name=vpc-id,Values=vpc-12345" --query 'Subnets[*].[SubnetId,AvailabilityZone,CidrBlock,MapPublicIpOnLaunch]' --output table

# Security groups
aws ec2 describe-security-groups --filters "Name=vpc-id,Values=vpc-12345" --query 'SecurityGroups[*].[GroupId,GroupName,Description]' --output table
```

## Environment Configuration

### 1. Create Configuration File

```bash
# Start with the minimal example
cp config/example-minimal.json config/dev.json

# Or use the full development example
cp config/dev.json config/my-env.json
```

### 2. Update Configuration

Edit your configuration file with actual values:

```json
{
  "projectKey": "my-project",
  "envName": "dev",
  "account": "123456789012",           // Your AWS Account ID
  "region": "us-east-1",               // Your target region

  "ecr": {
    "create": true,
    "repoName": "my-project-batch-jobs"
  },

  "batch": {
    "compute": {
      "create": true,
      "type": "FARGATE",
      "maxvCpus": 256,
      "vpcId": "vpc-0123456789abcdef0",           // Your VPC ID
      "subnetIds": [                              // Your private subnet IDs
        "subnet-0123456789abcdef0",
        "subnet-0123456789abcdef1"
      ],
      "securityGroupIds": ["sg-0123456789abcdef0"] // Your security group ID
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
    "enabled": false  // Start with disabled, enable later if needed
  },

  "notifications": {
    "emails": ["your-email@example.com"],  // Your email for notifications
    "alarmPeriodMinutes": 5,
    "failedJobsThreshold": 1
  }
}
```

### 3. Validate Configuration

```bash
# Check JSON syntax
node -e "console.log('Configuration is valid JSON')" -e "require('./config/dev.json')"

# Test CDK synthesis
npm run synth -- -c env=dev
```

## Deployment Process

### 1. Pre-Deployment Checks

```bash
# Verify AWS credentials
aws sts get-caller-identity

# Check CDK diff (shows what will be created/changed)
npm run diff -- -c env=dev

# Run tests
npm test

# Run linting
npm run lint
```

### 2. Deploy Stack

```bash
# Deploy with confirmation prompts
npm run deploy -- -c env=dev

# Deploy without prompts (use carefully)
npm run deploy -- -c env=dev --require-approval never

# Deploy with specific AWS profile
npm run deploy -- -c env=dev --profile my-aws-profile
```

### 3. Monitor Deployment

```bash
# Watch CloudFormation events in another terminal
watch -n 10 'aws cloudformation describe-stack-events --stack-name my-project-dev-batch --query "StackEvents[0:5].[Timestamp,ResourceStatus,ResourceType,LogicalResourceId]" --output table'

# Or use AWS Console
# Navigate to CloudFormation > Stacks > my-project-dev-batch > Events
```

### 4. Deployment Output

Successful deployment will show:

```
✅  my-project-dev-batch

Outputs:
my-project-dev-batch.EcrRepositoryUri = 123456789012.dkr.ecr.us-east-1.amazonaws.com/my-project-batch-jobs
my-project-dev-batch.JobQueueArn = arn:aws:batch:us-east-1:123456789012:job-queue/my-project-dev-batch-job-queue
my-project-dev-batch.ComputeEnvironmentArn = arn:aws:batch:us-east-1:123456789012:compute-environment/my-project-dev-batch-compute-env

Stack ARN:
arn:aws:cloudformation:us-east-1:123456789012:stack/my-project-dev-batch/12345678-1234-1234-1234-123456789012
```

## Post-Deployment Verification

### 1. Verify Resources

```bash
# Check Batch resources
aws batch describe-compute-environments --compute-environments my-project-dev-batch-compute-env
aws batch describe-job-queues --job-queues my-project-dev-batch-job-queue
aws batch describe-job-definitions --job-definition-name my-batch-job

# Check ECR repository
aws ecr describe-repositories --repository-names my-project-batch-jobs

# Check SNS topic
aws sns list-topics --query 'Topics[?contains(TopicArn, `my-project-dev-batch`)]'
```

### 2. Test Job Submission

```bash
# Submit a test job
JOB_ID=$(aws batch submit-job \
  --job-name test-job-$(date +%s) \
  --job-queue my-project-dev-batch-job-queue \
  --job-definition my-batch-job \
  --query 'jobId' --output text)

echo "Submitted job: $JOB_ID"

# Check job status
aws batch describe-jobs --jobs $JOB_ID --query 'jobs[0].status'

# View job logs (after job completes)
aws logs filter-log-events \
  --log-group-name "/aws/batch/job" \
  --filter-pattern "$JOB_ID"
```

### 3. Test Notifications

```bash
# Check SNS subscriptions
aws sns list-subscriptions-by-topic --topic-arn $(aws sns list-topics --query 'Topics[?contains(TopicArn, `my-project-dev-batch`)].TopicArn' --output text)

# Test alarm (optional - this will trigger a notification)
aws cloudwatch set-alarm-state \
  --alarm-name my-project-dev-batch-failed-jobs-alarm \
  --state-value ALARM \
  --state-reason "Testing notification system"
```

## Environment-Specific Deployments

### Development Environment

```bash
# Quick deployment for development
cp config/example-minimal.json config/dev.json
# Edit config/dev.json with your values
npm run deploy -- -c env=dev
```

**Development Characteristics:**
- Lower resource limits
- FARGATE compute type
- Minimal monitoring
- Single AZ deployment acceptable

### Staging Environment

```bash
# Production-like configuration
cp config/staging.json config/staging.json
# Edit with your staging values
npm run deploy -- -c env=staging
```

**Staging Characteristics:**
- Production-like resource allocation
- FARGATE_SPOT for cost savings
- Enhanced monitoring
- Multi-AZ deployment
- Shared ECR repository with production

### Production Environment

```bash
# High-availability configuration
cp config/prod.json config/prod.json
# Edit with your production values
npm run deploy -- -c env=prod
```

**Production Characteristics:**
- High resource limits
- FARGATE compute type (for reliability)
- Comprehensive monitoring and alerting
- Multi-AZ deployment required
- Strict security configurations

### Multi-Account Deployment

```bash
# Deploy to different accounts
npm run deploy -- -c env=dev --context account=111111111111 --context region=us-east-1
npm run deploy -- -c env=prod --context account=222222222222 --context region=us-east-1

# Or use different AWS profiles
npm run deploy -- -c env=dev --profile dev-account
npm run deploy -- -c env=prod --profile prod-account
```

## CI/CD Integration

### GitHub Actions Example

```yaml
name: Deploy AWS Batch Stack

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      - run: npm ci
      - run: npm run build
      - run: npm test
      - run: npm run lint

  deploy-dev:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      - run: npm ci
      - run: npm run build
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v2
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: us-east-1
      - run: npm run deploy -- -c env=dev --require-approval never

  deploy-prod:
    needs: deploy-dev
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      - run: npm ci
      - run: npm run build
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v2
        with:
          aws-access-key-id: ${{ secrets.PROD_AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.PROD_AWS_SECRET_ACCESS_KEY }}
          aws-region: us-east-1
      - run: npm run deploy -- -c env=prod --require-approval never
```

### GitLab CI Example

```yaml
stages:
  - test
  - deploy-dev
  - deploy-prod

variables:
  NODE_VERSION: "18"

test:
  stage: test
  image: node:${NODE_VERSION}
  script:
    - npm ci
    - npm run build
    - npm test
    - npm run lint

deploy-dev:
  stage: deploy-dev
  image: node:${NODE_VERSION}
  only:
    - main
  script:
    - npm ci
    - npm run build
    - npm run deploy -- -c env=dev --require-approval never
  environment:
    name: development

deploy-prod:
  stage: deploy-prod
  image: node:${NODE_VERSION}
  only:
    - main
  when: manual
  script:
    - npm ci
    - npm run build
    - npm run deploy -- -c env=prod --require-approval never
  environment:
    name: production
```

## Rollback Procedures

### Quick Rollback

```bash
# Rollback to previous stack version
aws cloudformation cancel-update-stack --stack-name my-project-dev-batch

# Or continue rollback if stack is in UPDATE_ROLLBACK_FAILED state
aws cloudformation continue-update-rollback --stack-name my-project-dev-batch
```

### Complete Stack Replacement

```bash
# 1. Export current configuration
aws cloudformation get-template --stack-name my-project-dev-batch > current-template.json

# 2. Destroy current stack (CAUTION: This deletes resources)
npm run destroy -- -c env=dev

# 3. Deploy previous version
git checkout previous-working-commit
npm run deploy -- -c env=dev
```

### Partial Rollback

```bash
# 1. Identify what changed
npm run diff -- -c env=dev

# 2. Revert specific changes in configuration
# Edit config/dev.json to previous values

# 3. Deploy changes
npm run deploy -- -c env=dev
```

### Emergency Procedures

If the stack is in a failed state:

```bash
# Check stack status
aws cloudformation describe-stacks --stack-name my-project-dev-batch --query 'Stacks[0].StackStatus'

# For UPDATE_ROLLBACK_FAILED
aws cloudformation continue-update-rollback --stack-name my-project-dev-batch

# For CREATE_FAILED or DELETE_FAILED
aws cloudformation delete-stack --stack-name my-project-dev-batch

# Monitor deletion
aws cloudformation wait stack-delete-complete --stack-name my-project-dev-batch
```

## Best Practices

### 1. Pre-Deployment

- Always run `npm run diff` before deployment
- Test configuration changes in development first
- Backup important data before major changes
- Review IAM permissions and security groups

### 2. During Deployment

- Monitor CloudFormation events
- Have rollback plan ready
- Deploy during maintenance windows for production
- Use `--require-approval never` only in CI/CD

### 3. Post-Deployment

- Verify all resources are healthy
- Test job submission
- Check monitoring and alerting
- Update documentation if needed

### 4. Multi-Environment Strategy

- Use consistent naming conventions
- Maintain separate AWS accounts for prod/non-prod
- Use infrastructure as code for all environments
- Implement proper change management processes

## Troubleshooting Deployment Issues

For detailed troubleshooting information, see [TROUBLESHOOTING.md](./TROUBLESHOOTING.md).

### Quick Checks

```bash
# Verify prerequisites
node --version && aws --version && cdk --version

# Check AWS connectivity
aws sts get-caller-identity

# Validate configuration
node -e "require('./config/dev.json')"

# Check CDK bootstrap
aws cloudformation describe-stacks --stack-name CDKToolkit

# Monitor deployment
aws cloudformation describe-stack-events --stack-name my-project-dev-batch
```