# AWS Batch CDK Stack - Troubleshooting Guide

This guide covers common issues and their solutions when deploying and using the AWS Batch CDK Stack.

## Table of Contents

- [Pre-Deployment Issues](#pre-deployment-issues)
- [Deployment Issues](#deployment-issues)
- [Runtime Issues](#runtime-issues)
- [Configuration Issues](#configuration-issues)
- [Permissions Issues](#permissions-issues)
- [Network Issues](#network-issues)
- [Monitoring and Debugging](#monitoring-and-debugging)

## Pre-Deployment Issues

### CDK Not Installed or Outdated

**Symptoms:**
- `cdk: command not found`
- Version compatibility errors

**Solutions:**
```bash
# Install CDK globally
npm install -g aws-cdk

# Update to latest version
npm update -g aws-cdk

# Verify installation
cdk --version
```

### Node.js Version Issues

**Symptoms:**
- `Error: Node.js version X is not supported`
- TypeScript compilation errors

**Solutions:**
```bash
# Check Node.js version (must be 18+)
node --version

# Install Node.js 18+ using nvm (recommended)
nvm install 18
nvm use 18

# Or download from nodejs.org
```

### AWS CLI Not Configured

**Symptoms:**
- `Unable to locate credentials`
- `The security token included in the request is invalid`

**Solutions:**
```bash
# Configure AWS CLI
aws configure

# Or use environment variables
export AWS_ACCESS_KEY_ID=your-access-key
export AWS_SECRET_ACCESS_KEY=your-secret-key
export AWS_DEFAULT_REGION=us-east-1

# Or use AWS profiles
aws configure --profile my-profile
export AWS_PROFILE=my-profile
```

## Deployment Issues

### CDK Bootstrap Required

**Error:**
```
Need to perform AWS CDK bootstrap on account 123456789012 in region us-east-1
```

**Solution:**
```bash
# Bootstrap CDK in your account/region
cdk bootstrap aws://123456789012/us-east-1

# Verify bootstrap
aws cloudformation describe-stacks --stack-name CDKToolkit
```

### Stack Already Exists

**Error:**
```
Stack my-project-dev-batch already exists
```

**Solutions:**
```bash
# Option 1: Update existing stack
cdk deploy --context env=dev

# Option 2: Check differences first
cdk diff --context env=dev

# Option 3: Destroy and recreate (CAUTION: This deletes resources)
cdk destroy --context env=dev
cdk deploy --context env=dev
```

### Resource Already Exists

**Error:**
```
Repository with name 'my-batch-jobs' already exists in registry
```

**Solutions:**

1. **Use existing repository (recommended):**
```json
{
  "ecr": {
    "create": false,
    "existingArn": "arn:aws:ecr:us-east-1:123456789012:repository/my-batch-jobs"
  }
}
```

2. **Use different name:**
```json
{
  "ecr": {
    "create": true,
    "repoName": "my-batch-jobs-v2"
  }
}
```

### Insufficient Permissions

**Error:**
```
User: arn:aws:iam::123456789012:user/username is not authorized to perform: batch:CreateComputeEnvironment
```

**Required Permissions:**
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "batch:*",
        "ec2:*",
        "iam:*",
        "ecr:*",
        "sns:*",
        "events:*",
        "logs:*",
        "cloudformation:*",
        "kms:*"
      ],
      "Resource": "*"
    }
  ]
}
```

**Solutions:**
1. Attach `AdministratorAccess` policy (for development)
2. Create custom policy with required permissions (for production)
3. Use IAM role with appropriate permissions

## Runtime Issues

### Job Fails to Start

**Symptoms:**
- Jobs stuck in `PENDING` or `RUNNABLE` state
- Jobs fail with `FAILED` status immediately

**Debugging Steps:**

1. **Check job queue status:**
```bash
aws batch describe-job-queues --job-queues my-project-dev-batch-job-queue
```

2. **Check compute environment status:**
```bash
aws batch describe-compute-environments --compute-environments my-project-dev-batch-compute-env
```

3. **Check job details:**
```bash
aws batch describe-jobs --jobs JOB_ID
```

**Common Causes:**
- Compute environment in `INVALID` state
- No available capacity
- Image pull failures
- IAM permission issues

### Container Image Issues

**Error:**
```
CannotPullContainerError: Error response from daemon: pull access denied
```

**Solutions:**

1. **Check ECR permissions:**
```bash
# Test ECR access
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin 123456789012.dkr.ecr.us-east-1.amazonaws.com

# Check repository exists
aws ecr describe-repositories --repository-names my-batch-jobs
```

2. **Verify image exists:**
```bash
aws ecr list-images --repository-name my-batch-jobs
```

3. **Check execution role permissions:**
The execution role needs `ecr:GetAuthorizationToken`, `ecr:BatchCheckLayerAvailability`, `ecr:GetDownloadUrlForLayer`, `ecr:BatchGetImage`

### Job Execution Failures

**Error:**
```
Task failed with exit code 1
```

**Debugging Steps:**

1. **Check CloudWatch logs:**
```bash
# Find log group
aws logs describe-log-groups --log-group-name-prefix "/aws/batch/job"

# View logs
aws logs get-log-events --log-group-name "/aws/batch/job" --log-stream-name "my-job/default/JOB_ID"
```

2. **Check job definition:**
```bash
aws batch describe-job-definitions --job-definition-name my-batch-job
```

3. **Test container locally:**
```bash
docker run --rm 123456789012.dkr.ecr.us-east-1.amazonaws.com/my-batch-jobs:latest echo "Hello World"
```

## Configuration Issues

### Invalid JSON Configuration

**Error:**
```
Unexpected token } in JSON at position 123
```

**Solutions:**
1. **Validate JSON syntax:**
```bash
# Use jq to validate
cat config/dev.json | jq .

# Or use Node.js
node -e "console.log(JSON.stringify(require('./config/dev.json'), null, 2))"
```

2. **Common JSON issues:**
- Trailing commas
- Missing quotes around strings
- Unescaped characters in strings

### Configuration Validation Errors

**Error:**
```
Configuration validation failed: VPC vpc-12345 not found
```

**Solutions:**

1. **Verify VPC exists:**
```bash
aws ec2 describe-vpcs --vpc-ids vpc-12345
```

2. **Find available VPCs:**
```bash
aws ec2 describe-vpcs --query 'Vpcs[*].[VpcId,Tags[?Key==`Name`].Value|[0],State]' --output table
```

3. **Find subnets in VPC:**
```bash
aws ec2 describe-subnets --filters "Name=vpc-id,Values=vpc-12345" --query 'Subnets[*].[SubnetId,AvailabilityZone,CidrBlock,MapPublicIpOnLaunch]' --output table
```

### CPU/Memory Combination Errors

**Error:**
```
Invalid CPU/Memory combination: 256 CPU with 4096 MiB memory
```

**Valid Combinations:**
- 256 CPU: 512, 1024, 2048 MiB
- 512 CPU: 1024, 2048, 3072, 4096 MiB
- 1024 CPU: 2048, 3072, 4096, 5120, 6144, 7168, 8192 MiB
- 2048 CPU: 4096, 5120, 6144, 7168, 8192, 9216, 10240, 11264, 12288, 13312, 14336, 15360, 16384 MiB
- 4096 CPU: 8192, 9216, 10240, 11264, 12288, 13312, 14336, 15360, 16384, 17408, 18432, 19456, 20480, 21504, 22528, 23552, 24576, 25600, 26624, 27648, 28672, 29696, 30720 MiB

## Permissions Issues

### IAM Role Creation Failures

**Error:**
```
User: arn:aws:iam::123456789012:user/username is not authorized to perform: iam:CreateRole
```

**Solutions:**

1. **Add IAM permissions:**
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "iam:CreateRole",
        "iam:AttachRolePolicy",
        "iam:PutRolePolicy",
        "iam:PassRole",
        "iam:GetRole",
        "iam:ListRolePolicies",
        "iam:ListAttachedRolePolicies"
      ],
      "Resource": "*"
    }
  ]
}
```

2. **Use existing roles (if available):**
Modify the stack to import existing IAM roles instead of creating new ones.

### Job Execution Permission Errors

**Error in job logs:**
```
AccessDenied: User: arn:aws:sts::123456789012:assumed-role/JobRole/job-id is not authorized to perform: s3:GetObject
```

**Solutions:**

1. **Add permissions to job role:**
The job role is created automatically but may need additional permissions for your specific use case.

2. **Check job role policies:**
```bash
aws iam list-attached-role-policies --role-name my-project-dev-batch-job-role
aws iam list-role-policies --role-name my-project-dev-batch-job-role
```

## Network Issues

### VPC Configuration Problems

**Error:**
```
Compute environment failed to launch instances: subnet-12345 does not exist
```

**Solutions:**

1. **Verify subnet exists:**
```bash
aws ec2 describe-subnets --subnet-ids subnet-12345
```

2. **Check subnet is in correct VPC:**
```bash
aws ec2 describe-subnets --filters "Name=vpc-id,Values=vpc-12345" --query 'Subnets[*].[SubnetId,AvailabilityZone]'
```

3. **Use private subnets (recommended):**
```json
{
  "batch": {
    "compute": {
      "subnetIds": ["subnet-private1", "subnet-private2"]
    }
  }
}
```

### Security Group Issues

**Error:**
```
Security group sg-12345 does not exist
```

**Solutions:**

1. **Find security groups:**
```bash
aws ec2 describe-security-groups --filters "Name=vpc-id,Values=vpc-12345" --query 'SecurityGroups[*].[GroupId,GroupName,Description]'
```

2. **Create minimal security group:**
```bash
aws ec2 create-security-group --group-name batch-compute-sg --description "Security group for Batch compute environment" --vpc-id vpc-12345
```

### Internet Access Issues

**Symptoms:**
- Jobs can't pull images from ECR
- Jobs can't access external APIs
- Jobs timeout during execution

**Solutions:**

1. **For private subnets (recommended):**
   - Ensure NAT Gateway or NAT Instance exists
   - Route table points to NAT for 0.0.0.0/0
   - VPC endpoints for AWS services (optional but recommended)

2. **For public subnets (not recommended for production):**
   - Ensure Internet Gateway attached to VPC
   - Route table points to IGW for 0.0.0.0/0
   - Subnets have `MapPublicIpOnLaunch` enabled

## Monitoring and Debugging

### Enable Debug Logging

```bash
# CDK debug logging
export CDK_DEBUG=true
cdk synth --context env=dev

# AWS CLI debug logging
aws --debug batch describe-jobs --jobs JOB_ID
```

### Monitor Stack Events

```bash
# Watch CloudFormation events during deployment
aws cloudformation describe-stack-events --stack-name my-project-dev-batch --query 'StackEvents[*].[Timestamp,ResourceStatus,ResourceType,LogicalResourceId,ResourceStatusReason]' --output table

# Follow events in real-time
watch -n 5 'aws cloudformation describe-stack-events --stack-name my-project-dev-batch --query "StackEvents[0:10].[Timestamp,ResourceStatus,ResourceType,LogicalResourceId]" --output table'
```

### Check Resource Status

```bash
# Batch resources
aws batch describe-compute-environments --compute-environments my-project-dev-batch-compute-env
aws batch describe-job-queues --job-queues my-project-dev-batch-job-queue
aws batch describe-job-definitions --job-definition-name my-batch-job

# ECR repository
aws ecr describe-repositories --repository-names my-batch-jobs

# SNS topic
aws sns list-topics --query 'Topics[?contains(TopicArn, `my-project-dev-batch`)]'

# CloudWatch alarms
aws cloudwatch describe-alarms --alarm-names my-project-dev-batch-failed-jobs-alarm
```

### Test Job Submission

```bash
# Submit test job
aws batch submit-job \
  --job-name test-job-$(date +%s) \
  --job-queue my-project-dev-batch-job-queue \
  --job-definition my-batch-job

# Check job status
aws batch list-jobs --job-queue my-project-dev-batch-job-queue --job-status RUNNING
```

### CloudWatch Logs

```bash
# List log groups
aws logs describe-log-groups --log-group-name-prefix "/aws/batch"

# Get recent log events
aws logs filter-log-events --log-group-name "/aws/batch/job" --start-time $(date -d '1 hour ago' +%s)000

# Follow logs in real-time
aws logs tail "/aws/batch/job" --follow
```

## Getting Additional Help

### AWS Support Resources

1. **AWS Documentation:**
   - [AWS Batch User Guide](https://docs.aws.amazon.com/batch/)
   - [CDK Developer Guide](https://docs.aws.amazon.com/cdk/)

2. **AWS Forums:**
   - [AWS Batch Forum](https://forums.aws.amazon.com/forum.jspa?forumID=253)
   - [CDK GitHub Issues](https://github.com/aws/aws-cdk/issues)

3. **AWS Support:**
   - Create support case in AWS Console
   - Use AWS Trusted Advisor for recommendations

### Collecting Information for Support

When seeking help, collect this information:

```bash
# CDK version
cdk --version

# Node.js version
node --version

# AWS CLI version
aws --version

# Stack template
cdk synth --context env=dev > stack-template.yaml

# Stack events
aws cloudformation describe-stack-events --stack-name my-project-dev-batch > stack-events.json

# Configuration (remove sensitive data)
cat config/dev.json
```

### Common Commands for Troubleshooting

```bash
# Validate configuration
node -e "console.log(JSON.stringify(require('./config/dev.json'), null, 2))"

# Check CDK diff
cdk diff --context env=dev

# Synthesize template
cdk synth --context env=dev

# List stacks
aws cloudformation list-stacks --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE

# Get stack outputs
aws cloudformation describe-stacks --stack-name my-project-dev-batch --query 'Stacks[0].Outputs'

# Test AWS connectivity
aws sts get-caller-identity
```