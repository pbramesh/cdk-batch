# Design Document

## Overview

The AWS Batch CDK Stack is a TypeScript-based CDK v2 application that provides a reusable, configurable infrastructure-as-code solution for AWS Batch workloads. The design emphasizes modularity, configurability, and the ability to either create new resources or import existing ones based on configuration flags.

The architecture follows CDK best practices with separate construct files for different concerns, environment-based configuration loading, comprehensive testing, and strict compliance with security standards through cdk-nag integration.

## Architecture

### High-Level Architecture

```mermaid
graph TB
    subgraph "CDK Application"
        A[bin/app.ts] --> B[BatchStack]
        B --> C[ECR Module]
        B --> D[Batch Module]
        B --> E[Scheduler Module]
        B --> F[Notifications Module]
        B --> G[Shared Utilities]
    end

    subgraph "Configuration"
        H[config/dev.json] --> A
        I[config/prod.json] --> A
        J[cdk.json] --> A
    end

    subgraph "AWS Resources"
        C --> K[ECR Repository]
        D --> L[Compute Environment]
        D --> M[Job Queue]
        D --> N[Job Definition]
        E --> O[EventBridge Rule]
        F --> P[SNS Topic]
        F --> Q[CloudWatch Alarm]
    end

    subgraph "Testing & Compliance"
        R[Jest Tests] --> B
        S[cdk-nag] --> B
        T[ESLint/Prettier] --> B
    end
```

### Project Structure

```
├── bin/
│   └── app.ts                 # CDK app entry point
├── lib/
│   ├── batch-stack.ts         # Main stack orchestrator
│   ├── constructs/
│   │   ├── ecr.ts            # ECR repository construct
│   │   ├── batch.ts          # Batch compute/queue/job constructs
│   │   ├── scheduler.ts      # EventBridge scheduling construct
│   │   └── notifications.ts  # SNS and monitoring construct
│   ├── shared.ts             # Utility functions for import/create logic
│   └── types.ts              # TypeScript interfaces for configuration
├── config/
│   ├── dev.json              # Development environment config
│   └── prod.json             # Production environment config
├── test/
│   └── batch-stack.test.ts   # CDK unit tests
├── cdk.json                  # CDK configuration
├── package.json              # Node.js dependencies and scripts
└── README.md                 # Documentation
```

## Components and Interfaces

### Configuration Interface

```typescript
interface BatchStackConfig {
  projectKey: string;
  envName: string;
  account: string;
  region: string;

  ecr: {
    create: boolean;
    repoName?: string;
    existingArn?: string;
  };

  batch: {
    compute: {
      create: boolean;
      type: 'FARGATE' | 'FARGATE_SPOT';
      maxvCpus: number;
      vpcId: string;
      subnetIds: string[];
      securityGroupIds: string[];
      existingArn?: string;
    };
    jobQueue: {
      create: boolean;
      priority: number;
      existingArn?: string;
    };
    jobDefinition: {
      name: string;
      cpu: number;
      memory: number;
      command: string[];
      environment: Record<string, string>;
    };
  };

  scheduler: {
    enabled: boolean;
    scheduleExpression?: string;
    jobName?: string;
    retryAttempts?: number;
  };

  notifications: {
    emails: string[];
    alarmPeriodMinutes: number;
    failedJobsThreshold: number;
  };
}
```

### ECR Construct

The ECR construct handles both creation and import scenarios:

- **Create Mode**: Creates new ECR repository with KMS encryption and image scanning
- **Import Mode**: Imports existing repository by ARN
- **Outputs**: Repository URI for use in job definitions

Key features:

- Conditional resource creation based on configuration
- Proper tagging and security settings
- Integration with job definition container configuration

### Batch Construct

The Batch construct manages the core AWS Batch infrastructure:

- **Compute Environment**: FARGATE or FARGATE_SPOT with VPC configuration
- **Job Queue**: Configurable priority with compute environment attachment
- **Job Definition**: ECS-based with proper IAM roles and logging

Design decisions:

- Separate IAM roles for job execution vs. job runtime permissions
- CloudWatch log group per job definition for isolation
- Least-privilege IAM with specific resource ARN targeting

### Scheduler Construct

Optional EventBridge-based job scheduling:

- **EventBridge Rule**: Cron/rate expression scheduling
- **Batch Target**: Proper job submission configuration
- **IAM Role**: Scoped permissions for batch:SubmitJob

Security considerations:

- IAM role limited to specific job queue and definition ARNs
- Proper event payload transformation for Batch parameters

### Notifications Construct

Comprehensive failure monitoring and alerting:

- **SNS Topic**: KMS-encrypted with email subscriptions
- **EventBridge Rule**: Batch job state change monitoring
- **CloudWatch Alarm**: Metric-based failure detection

Monitoring strategy:

- Dual notification paths for redundancy
- Configurable thresholds and evaluation periods
- Proper event filtering for relevant failures only

### Shared Utilities

Common functions for resource management:

- **Import/Create Logic**: Conditional resource handling
- **Tagging Utilities**: Consistent tag application
- **Validation Functions**: Configuration validation
- **ARN Parsing**: Resource ARN manipulation

## Data Models

### Stack Props Interface

```typescript
interface BatchStackProps extends StackProps {
  config: BatchStackConfig;
}
```

### Resource Outputs

```typescript
interface BatchStackOutputs {
  ecrRepositoryUri?: string;
  computeEnvironmentArn: string;
  jobQueueArn: string;
  jobDefinitionArn: string;
  snsTopicArn: string;
}
```

### IAM Role Configurations

```typescript
interface JobRoleConfig {
  roleName: string;
  policies: PolicyStatement[];
  assumedBy: ServicePrincipal;
}

interface ExecutionRoleConfig {
  roleName: string;
  managedPolicies: IManagedPolicy[];
  inlinePolicies: Record<string, PolicyDocument>;
}
```

## Error Handling

### Configuration Validation

- **Schema Validation**: JSON schema validation for configuration files
- **Cross-Reference Validation**: Ensure ARNs exist when import mode is used
- **Environment Consistency**: Validate account/region consistency

### Resource Creation Failures

- **Rollback Strategy**: CDK native rollback with proper cleanup
- **Dependency Management**: Explicit resource dependencies to prevent race conditions
- **Error Propagation**: Clear error messages with actionable guidance

### Runtime Monitoring

- **Job Failure Detection**: Multiple monitoring mechanisms for redundancy
- **Notification Delivery**: SNS topic with DLQ for failed notifications
- **Alarm State Management**: Proper alarm state transitions and recovery

## Testing Strategy

### Unit Testing Approach

```typescript
// Example test structure
describe('BatchStack', () => {
  test('creates ECR repository when configured', () => {
    // Template assertion for ECR repository presence
  });

  test('imports existing resources when configured', () => {
    // Template assertion for import behavior
  });

  test('configures proper IAM permissions', () => {
    // IAM policy validation
  });
});
```

### Test Categories

1. **Resource Creation Tests**: Verify correct resource creation based on configuration
2. **Import Logic Tests**: Validate existing resource import functionality
3. **IAM Permission Tests**: Ensure least-privilege access patterns
4. **Integration Tests**: End-to-end configuration scenarios
5. **Compliance Tests**: cdk-nag integration and security validation

### Continuous Integration

- **Synthesis Validation**: Ensure templates synthesize without errors
- **Security Scanning**: Automated cdk-nag execution
- **Code Quality**: ESLint and Prettier validation
- **Test Coverage**: Minimum coverage thresholds for critical paths

## Security Considerations

### IAM Best Practices

- **Least Privilege**: Minimal permissions for each role
- **Resource-Specific ARNs**: No wildcard permissions where possible
- **Cross-Service Boundaries**: Proper service-to-service authentication

### Encryption Standards

- **SNS Topic**: KMS encryption with customer-managed keys
- **ECR Repository**: KMS encryption for image storage
- **CloudWatch Logs**: Encryption in transit and at rest

### Network Security

- **VPC Integration**: Batch compute in private subnets
- **Security Groups**: Minimal ingress/egress rules
- **Service Endpoints**: VPC endpoints for AWS service communication

### Compliance Integration

- **cdk-nag Rules**: Comprehensive security rule validation
- **Suppression Documentation**: Clear justification for any suppressions
- **Tagging Compliance**: Consistent resource tagging for governance

## Deployment Strategy

### Environment Promotion

1. **Development**: Full feature testing with synthetic workloads
2. **Staging**: Production-like environment for integration testing
3. **Production**: Blue/green deployment with rollback capability

### Configuration Management

- **Environment-Specific Configs**: Separate configuration files per environment
- **Secret Management**: Integration with AWS Secrets Manager for sensitive values
- **Parameter Validation**: Runtime validation of configuration parameters

### Monitoring and Observability

- **CloudWatch Dashboards**: Custom dashboards for batch job monitoring
- **X-Ray Tracing**: Distributed tracing for job execution flows
- **Cost Monitoring**: Resource tagging for cost allocation and tracking
