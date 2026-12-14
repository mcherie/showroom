#!/usr/bin/env bash
# check-env: Validates required environment variables before starting dev server
# Shows helpful messages if .env.local is missing or if required keys are not set

set -euo pipefail

ENV_FILE=".env.local"
EXAMPLE_FILE=".env.example"
MISSING_VARS=()
WARNINGS=()

# ANSI color codes
RED='\033[0;31m'
YELLOW='\033[1;33m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo ""
echo -e "${BLUE}Checking environment variables...${NC}"
echo ""

# Check if .env.local exists
if [[ ! -f "$ENV_FILE" ]]; then
    echo -e "${RED}✗ Missing $ENV_FILE file${NC}"
    echo ""
    echo "To set up your environment:"
    echo -e "  ${GREEN}1.${NC} Copy the example file:"
    echo -e "     ${BLUE}cp $EXAMPLE_FILE $ENV_FILE${NC}"
    echo ""
    echo -e "  ${GREEN}2.${NC} Edit $ENV_FILE and add your keys:"
    echo -e "     ${BLUE}NEXT_PUBLIC_POSTHOG_KEY${NC} - Get from https://posthog.com (optional for dev)"
    echo -e "     ${BLUE}REDIS_URL${NC} - Redis connection URL (required for Hot Takes demo)"
    echo ""
    echo -e "  ${GREEN}3.${NC} Start a local Redis server (if needed):"
    echo -e "     ${BLUE}docker run -d -p 6379:6379 redis${NC}"
    echo "     or install Redis locally"
    echo ""
    exit 1
fi

# Helper function to trim whitespace
trim() {
    local var="$1"
    # Remove leading whitespace
    var="${var#"${var%%[![:space:]]*}"}"
    # Remove trailing whitespace
    var="${var%"${var##*[![:space:]]}"}"
    echo "$var"
}

# Load environment variables from .env.local safely
# Parse line by line to avoid executing arbitrary code
while IFS= read -r line || [[ -n "$line" ]]; do
    # Skip empty lines and comments
    [[ -z "$line" || "$line" =~ ^[[:space:]]*#.*$ ]] && continue
    
    # Split on first '=' only
    if [[ "$line" =~ ^([^=]+)=(.*)$ ]]; then
        key="${BASH_REMATCH[1]}"
        value="${BASH_REMATCH[2]}"
        
        # Trim whitespace
        key=$(trim "$key")
        value=$(trim "$value")
        
        # Remove surrounding quotes if both leading and trailing quotes match
        if [[ "$value" =~ ^\"(.*)\"$ ]]; then
            value="${BASH_REMATCH[1]}"
        elif [[ "$value" =~ ^\'(.*)\'$ ]]; then
            value="${BASH_REMATCH[1]}"
        fi
        
        # Export the variable
        export "$key=$value"
    fi
done < "$ENV_FILE"

# Check for PostHog keys (warning only, not required for dev)
if [[ -z "${NEXT_PUBLIC_POSTHOG_KEY:-}" ]]; then
    WARNINGS+=("NEXT_PUBLIC_POSTHOG_KEY is not set - Analytics will be disabled")
fi

if [[ -z "${NEXT_PUBLIC_POSTHOG_HOST:-}" ]]; then
    WARNINGS+=("NEXT_PUBLIC_POSTHOG_HOST is not set - Using default PostHog host")
fi

# Check for c15t URL (warning only, consent banner degrades gracefully)
if [[ -z "${NEXT_PUBLIC_C15T_URL:-}" ]]; then
    WARNINGS+=("NEXT_PUBLIC_C15T_URL is not set - Cookie consent banner will use local-only mode")
fi

# Check for Redis URL (required for Hot Takes demo)
if [[ -z "${REDIS_URL:-}" ]]; then
    MISSING_VARS+=("REDIS_URL")
fi

# Display warnings
if [[ ${#WARNINGS[@]} -gt 0 ]]; then
    echo -e "${YELLOW}⚠ Warnings:${NC}"
    for warning in "${WARNINGS[@]}"; do
        echo -e "  ${YELLOW}•${NC} $warning"
    done
    echo ""
fi

# Display errors and exit if there are missing required variables
if [[ ${#MISSING_VARS[@]} -gt 0 ]]; then
    echo -e "${RED}✗ Missing required environment variables:${NC}"
    for var in "${MISSING_VARS[@]}"; do
        echo -e "  ${RED}•${NC} $var"
    done
    echo ""
    echo "The Hot Takes Board demo requires Redis to persist data."
    echo ""
    echo "To fix this:"
    echo -e "  ${GREEN}1.${NC} Start a local Redis server:"
    echo -e "     ${BLUE}docker run -d -p 6379:6379 redis${NC}"
    echo "     or install Redis locally"
    echo ""
    echo -e "  ${GREEN}2.${NC} Add to your $ENV_FILE:"
    echo -e "     ${BLUE}REDIS_URL=redis://localhost:6379${NC}"
    echo ""
    echo -e "${YELLOW}Note:${NC} If you don't need the Hot Takes demo, you can remove it."
    echo "      See docs/recipes/reset-template.md for instructions."
    echo ""
    exit 1
fi

echo -e "${GREEN}✓ Environment configuration valid${NC}"
echo ""
