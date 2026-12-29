# Code Cleanup Checklist

## 1. Validation & Error Handling

### Input Validation 

- [] Standardize input validation helpers across tools.
- [] Ensure every external call returns structured errors with type, message, and status code where applicable.
- [] Avoid raising raw exceptions to callers unless intentionally part of the contract.
- [] Validate all date inputs and document required formats.
- [] Check empty result handling to avoid indexing into missing rows.



- [ ] All tool parameters have proper type validation
- [ ] String inputs checked for:
  - [ ] Non-empty values where required
  - [ ] Maximum length constraints
  - [ ] Valid characters/format (regex patterns)
  - [ ] SQL injection prevention (parameterized queries only)
- [ ] Numeric inputs validated for ranges
- [ ] Date inputs validated for format and logical constraints
- [ ] Optional vs required parameters clearly defined




### Error Handling
- [ ] All database queries wrapped in try-except blocks
- [ ] All API calls have timeout handling
- [ ] Consistent error response format across all tools
  - [ ] `{"success": bool, "result": any, "error": {"type": str, "message": str}}`
- [ ] Error types standardized:
  - [ ] `ValidationError` - input validation failures
  - [ ] `ConnectionError` - DB/API connection issues
  - [ ] `QueryError` - SQL execution failures
  - [ ] `AuthenticationError` - OAuth/auth failures
- [ ] User-friendly error messages (no stack traces exposed)
- [ ] Sensitive data removed from error messages

### Database-Specific
- [ ] Connection pooling implemented
- [ ] Connection timeout configured
- [ ] Proper connection cleanup in finally blocks
- [ ] Transaction rollback on errors
- [ ] Parameterized queries (no string concatenation)
- [ ] NULL handling in query results

## 2. DB/API Access

### Database Access
- [ ] All database credentials stored in environment variables
- [ ] Connection strings not hardcoded
- [ ] Database connection parameters configurable
- [ ] Connection retry logic implemented
- [ ] Proper cursor/connection closing
- [ ] SQL queries use bind parameters (`:param` for Oracle, `?` for SQLite)
- [ ] Query timeouts configured
- [ ] No `SELECT *` - explicit column lists only

### API Access
- [ ] OAuth tokens cached and refreshed properly
- [ ] API keys stored in environment variables
- [ ] Rate limiting considered
- [ ] Timeout values appropriate for each endpoint
- [ ] Retry logic for transient failures
- [ ] HTTP status codes properly handled
- [ ] Response validation before parsing
- [ ] SSL/TLS certificate validation enabled

### Performance
- [ ] Database indexes documented for required queries
- [ ] N+1 query problems identified and resolved
- [ ] Large result sets paginated
- [ ] Query result caching where appropriate
- [ ] Connection pooling limits set

## 3. Config & Secrets

### Environment Variables
- [ ] All secrets in environment variables (no hardcoded values)
- [ ] `.env.example` file provided with placeholders
- [ ] `.env` file in `.gitignore`
- [ ] Required environment variables documented
- [ ] Environment variable validation on startup
- [ ] Default values defined where appropriate
- [ ] Environment-specific configs (dev/test/prod)

### Secret Management
- [ ] No credentials in code
- [ ] No credentials in comments
- [ ] No credentials in logs
- [ ] OAuth client secrets protected
- [ ] Database passwords protected
- [ ] API keys protected
- [ ] No credentials in error messages
- [ ] No credentials in git history

### Configuration Files
- [ ] `config.json` or similar for non-secret settings
- [ ] Configuration schema validated
- [ ] Environment overrides supported
- [ ] Sensitive files in `.gitignore`
- [ ] Example config files provided

## 4. Code Quality

### Code Organization
- [ ] Single Responsibility Principle followed
- [ ] Functions under 50 lines where possible
- [ ] No code duplication (DRY principle)
- [ ] Consistent naming conventions
- [ ] Clear function/variable names (no abbreviations unless common)
- [ ] Magic numbers replaced with named constants
- [ ] Type hints used consistently (Python 3.7+)

### Documentation
- [ ] All tools have clear docstrings
- [ ] Parameters documented with types
- [ ] Return values documented
- [ ] Business rules documented in code
- [ ] Complex logic explained with comments
- [ ] README.md complete and up-to-date
- [ ] API documentation generated/available

### Testing
- [ ] Unit tests for validation logic
- [ ] Integration tests for database queries
- [ ] Mock tests for external API calls
- [ ] Edge cases covered
- [ ] Error conditions tested
- [ ] Test data fixtures available
- [ ] Tests pass consistently

### Logging
- [ ] Appropriate logging levels (DEBUG/INFO/WARNING/ERROR)
- [ ] No sensitive data in logs
- [ ] Structured logging format
- [ ] Correlation IDs for request tracking
- [ ] Log rotation configured
- [ ] Performance metrics logged where relevant

### Dependencies
- [ ] `requirements.txt` or `pyproject.toml` up-to-date
- [ ] Unused dependencies removed
- [ ] Dependency versions pinned
- [ ] Security vulnerabilities checked (`pip audit`)
- [ ] License compatibility verified

## 5. Project Structure

### File Organization
- [ ] Logical folder structure
  - [ ] `/tools/` - Tool implementations
  - [ ] `/config/` - Configuration files
  - [ ] `/utils/` - Shared utilities
  - [ ] `/models/` - Data models/schemas
  - [ ] `/tests/` - Test files
- [ ] Related code grouped together
- [ ] No circular dependencies
- [ ] Clear separation of concerns

### MCP Server Structure
- [ ] Tool definitions in dedicated files/modules
- [ ] Database clients in separate module
- [ ] API clients in separate module
- [ ] Validation logic centralized
- [ ] Server configuration centralized
- [ ] Tool registration clear and consistent

### Files to Review
- [ ] `.gitignore` complete (includes `.env`, `__pycache__`, `.pytest_cache`, etc.)
- [ ] `README.md` includes:
  - [ ] Project description
  - [ ] Setup instructions
  - [ ] Environment variables required
  - [ ] Tool descriptions
  - [ ] Usage examples
  - [ ] Testing instructions
- [ ] `LICENSE` file present
- [ ] `CHANGELOG.md` maintained
- [ ] `.editorconfig` or code formatter config

### Naming Conventions
- [ ] Consistent tool naming pattern
- [ ] Clear prefix/suffix conventions (e.g., `_query_tool`, `_test_tool`)
- [ ] Database source names descriptive
- [ ] Configuration keys consistent
- [ ] File names match module/class names

### Code Standards
- [ ] Follows PEP 8 (Python) style guide
- [ ] Linter configured (pylint, flake8, ruff)
- [ ] Code formatter configured (black, autopep8)
- [ ] Pre-commit hooks set up
- [ ] Type checking enabled (mypy)

## 6. Security Checklist

### General Security
- [ ] No hardcoded credentials anywhere
- [ ] No exposed secrets in git history
- [ ] SQL injection prevented (parameterized queries)
- [ ] Input sanitization for all user inputs
- [ ] Output encoding to prevent injection
- [ ] Least privilege principle for DB users
- [ ] API authentication properly implemented
- [ ] HTTPS used for all external APIs

### Data Protection
- [ ] PII/sensitive data not logged
- [ ] Sensitive data not returned in errors
- [ ] Database connections encrypted (SSL/TLS)
- [ ] Credentials transmitted securely

## 7. Deployment Readiness

- [ ] Environment variables documented
- [ ] Deployment instructions in README
- [ ] Health check endpoint available
- [ ] Graceful shutdown implemented
- [ ] Resource limits considered
- [ ] Monitoring/observability setup
- [ ] Error alerting configured
- [ ] Backup strategy for databases

---

## Priority Levels

**Critical (Fix Immediately):**
- Security vulnerabilities
- Hardcoded credentials
- SQL injection risks
- Unhandled errors in production code

**High (Fix Soon):**
- Missing input validation
- Improper error handling
- Missing documentation
- Code duplication

**Medium (Plan to Fix):**
- Code organization issues
- Missing tests
- Performance optimizations
- Logging improvements

**Low (Nice to Have):**
- Code style consistency
- Additional documentation
- Refactoring for readability

---

**Last Updated:** May 5, 2026