#!/bin/bash
# ========================================
# Verify Deployment Readiness - pricofy-location-service
# ========================================
#
# This script verifies all prerequisites for deploying
# pricofy-location-service via GitHub Actions
#
# Usage: ./verify-deployment-ready.sh [dev|prod]
#

set -e

ENVIRONMENT="${1:-dev}"
REGION="eu-west-1"

echo "=========================================="
echo "Verifying Deployment Readiness"
echo "Environment: $ENVIRONMENT"
echo "Region: $REGION"
echo "=========================================="
echo ""

# ========================================
# 1. Check AWS CLI is configured
# ========================================
echo "✅ Step 1: Checking AWS CLI..."
if ! command -v aws &> /dev/null; then
    echo "❌ AWS CLI not installed. Install with: brew install awscli"
    exit 1
fi

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text 2>/dev/null || echo "")
if [ -z "$ACCOUNT_ID" ]; then
    echo "❌ AWS CLI not configured. Run: aws configure"
    exit 1
fi

echo "   ✓ AWS CLI configured"
echo "   ✓ Account ID: $ACCOUNT_ID"
echo ""

# ========================================
# 2. Check SSM Parameters exist
# ========================================
echo "✅ Step 2: Checking SSM Parameters..."

check_ssm_parameter() {
    local param_name=$1
    local required=$2
    
    # Try to get parameter and capture error
    local error_output
    error_output=$(aws ssm get-parameter --name "$param_name" --region "$REGION" --output text 2>&1)
    local exit_code=$?
    
    if [ $exit_code -eq 0 ]; then
        echo "   ✓ $param_name exists"
        return 0
    else
        if [ "$required" = "true" ]; then
            echo "   ❌ $param_name NOT FOUND (required)"
            echo "      Error: $error_output"
            return 1
        else
            echo "   ⚠️  $param_name NOT FOUND (optional)"
            echo "      Error: $error_output"
            return 0
        fi
    fi
}

MISSING_PARAMS=0

# Required parameters
check_ssm_parameter "/pricofy/$ENVIRONMENT/maxmind-license-key" "true" || MISSING_PARAMS=$((MISSING_PARAMS+1))

if [ $MISSING_PARAMS -gt 0 ]; then
    echo ""
    echo "❌ Missing $MISSING_PARAMS required SSM parameter(s)"
    echo ""
    echo "Create them with:"
    echo "  aws ssm put-parameter --name /pricofy/$ENVIRONMENT/maxmind-license-key --value 'YOUR_LICENSE_KEY' --type SecureString --region $REGION"
    echo ""
    exit 1
fi

echo ""

# ========================================
# 3. Check CDK Bootstrap
# ========================================
echo "✅ Step 3: Checking CDK Bootstrap..."

CDK_BOOTSTRAP=$(aws cloudformation describe-stacks \
    --stack-name CDKToolkit \
    --region "$REGION" \
    --query 'Stacks[0].StackStatus' \
    --output text 2>/dev/null || echo "NOT_FOUND")

if [ "$CDK_BOOTSTRAP" = "CREATE_COMPLETE" ] || [ "$CDK_BOOTSTRAP" = "UPDATE_COMPLETE" ]; then
    echo "   ✓ CDK Bootstrap complete"
else
    echo "   ❌ CDK not bootstrapped (status: $CDK_BOOTSTRAP)"
    echo ""
    echo "Bootstrap CDK with:"
    echo "  cd ../pricofy-infra/aws-setup"
    echo "  ./bootstrap-cdk-github-actions.sh $ACCOUNT_ID <GITHUB_ROLE_ARN> $REGION"
    echo ""
    exit 1
fi

echo ""

# ========================================
# 4. Check GitHub OIDC Provider
# ========================================
echo "✅ Step 4: Checking GitHub OIDC Provider..."

OIDC_PROVIDER=$(aws iam list-open-id-connect-providers \
    --query 'OpenIDConnectProviderList[?contains(Arn, `token.actions.githubusercontent.com`)].Arn' \
    --output text 2>/dev/null || echo "")

if [ -z "$OIDC_PROVIDER" ]; then
    echo "   ❌ GitHub OIDC provider not found"
    echo ""
    echo "Create it with:"
    echo "  cd ../pricofy-infra/aws-setup"
    echo "  ./setup-github-oidc.sh"
    echo ""
    exit 1
fi

echo "   ✓ GitHub OIDC provider exists"
echo "   ✓ ARN: $OIDC_PROVIDER"
echo ""

# ========================================
# 5. Check GitHub Actions IAM Role
# ========================================
echo "✅ Step 5: Checking GitHub Actions IAM Role..."

# Try common role names
ROLE_NAMES=(
    "GitHubActionsDeployRole"
    "GitHubActions-PricofyLocationService-Deploy"
    "GitHubActionsDeployRole-$ENVIRONMENT"
)

ROLE_ARN=""
for role_name in "${ROLE_NAMES[@]}"; do
    ARN=$(aws iam get-role --role-name "$role_name" --query 'Role.Arn' --output text 2>/dev/null || echo "")
    if [ -n "$ARN" ]; then
        ROLE_ARN=$ARN
        echo "   ✓ IAM Role found: $role_name"
        echo "   ✓ ARN: $ROLE_ARN"
        break
    fi
done

if [ -z "$ROLE_ARN" ]; then
    echo "   ❌ GitHub Actions IAM role not found"
    echo "   Tried: ${ROLE_NAMES[*]}"
    echo ""
    echo "Create it with:"
    echo "  cd ../pricofy-infra/aws-setup"
    echo "  ./setup-github-oidc.sh"
    echo ""
    exit 1
fi

echo ""

# ========================================
# 6. Check MaxMind Layer (optional)
# ========================================
echo "✅ Step 6: Checking MaxMind Layer..."

LAYER_NAME="pricofy-maxmind-geolite2-$ENVIRONMENT"
LAYER_VERSION=$(aws lambda list-layer-versions \
    --layer-name "$LAYER_NAME" \
    --region "$REGION" \
    --max-items 1 \
    --query 'LayerVersions[0].Version' \
    --output text 2>/dev/null || echo "None")

if [ "$LAYER_VERSION" != "None" ] && [ -n "$LAYER_VERSION" ]; then
    echo "   ✓ MaxMind Layer exists (v$LAYER_VERSION)"
    echo "   ℹ️  Layer will be updated automatically by updater Lambda"
else
    echo "   ⚠️  MaxMind Layer not found (will be created on first deployment)"
    echo "   ℹ️  Updater Lambda will create the layer automatically"
fi

echo ""

# ========================================
# 7. Summary & Next Steps
# ========================================
echo "=========================================="
echo "✅ ALL CHECKS PASSED"
echo "=========================================="
echo ""
echo "Your environment is ready for deployment!"
echo ""
echo "📋 Configuration Summary:"
echo "   • Environment: $ENVIRONMENT"
echo "   • AWS Account: $ACCOUNT_ID"
echo "   • Region: $REGION"
echo "   • CDK Bootstrap: ✓"
echo "   • SSM Parameters: ✓"
echo "   • GitHub OIDC: ✓"
echo "   • IAM Role: ✓"
echo ""
echo "🚀 Next Steps:"
echo ""
echo "1. Configure GitHub Secrets (if not done):"
echo "   gh secret set AWS_ACCOUNT_ID_DEV -b\"$ACCOUNT_ID\""
echo "   gh secret set AWS_ROLE_ARN_DEV -b\"$ROLE_ARN\""
echo ""
echo "2. Deploy via GitHub Actions:"
echo "   git push origin develop"
echo "   # OR manually trigger in GitHub UI"
echo ""
echo "3. Monitor deployment:"
echo "   https://github.com/<YOUR_REPO>/actions"
echo ""

