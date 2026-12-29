# Use Python 3.11 slim image as base
FROM python:3.11-slim

# Set working directory
WORKDIR /app

# Copy requirements first to leverage Docker cache
COPY requirements.txt .

# Install Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy the source code
COPY src/ ./src/

# Create a non-root user for security
RUN useradd -m -u 1000 mcpuser && chown -R mcpuser:mcpuser /app
USER mcpuser

# Set environment variables (parent of `src` must be on PYTHONPATH for `from src....` imports)
ENV PYTHONPATH=/app
ENV PYTHONUNBUFFERED=1

# Expose the port (can be overridden with -p flag)
EXPOSE 8000

# Run from /app so `src` is a proper package root on sys.path
WORKDIR /app
CMD ["python", "-m", "src.server"]
