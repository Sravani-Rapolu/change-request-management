import json
import logging
import ssl
from typing import Dict, Any
from kafka import KafkaProducer
from src.mcp_instance import mcp
from src.config.config import  KAFKA_BROKERS_CNS, KAFKA_TOPIC_CNS
from src.config.tool_config_loader import get_tool_config
from src.utils.credentials import get_service_credentials
from src.utils.validation_helpers import create_error_response

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

_CFG = get_tool_config("cns_send_message")

ssl_context = ssl.create_default_context()
ssl_context.check_hostname = False
ssl_context.verify_mode = ssl.CERT_NONE


@mcp.tool()
async def cns_send_message(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Send a message payload to the configured Kafka topic via SASL_SSL.

    Authenticates using service credentials retrieved at runtime and publishes
    the given payload to the Kafka topic defined in the application config.

    Args:
        payload: The message dictionary to serialize as JSON and send to Kafka.
            Must be a non-empty dictionary. Maximum serialized size: 1MB.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the message was sent successfully.
            - result (dict | None): Contains 'brokers_used', 'topic', and
              'send_result' when successful.
            - error (dict | None): Contains 'type' and 'message' on failure.
              Possible error types: ValidationError, AuthenticationError,
              ConfigurationError, SendError, ConnectionError.
    """
    # ===== INPUT VALIDATION =====
    # Validate payload is a dictionary
    if not isinstance(payload, dict):
        error_msg = f"payload must be a dictionary, got {type(payload).__name__}"
        logger.warning("Validation failed: %s", error_msg)
        return create_error_response("ValidationError", error_msg)
    
    # Validate payload is not empty
    if not payload:
        error_msg = "payload cannot be empty"
        logger.warning("Validation failed: %s", error_msg)
        return create_error_response("ValidationError", error_msg)
    
    # Validate payload size (prevent excessively large messages)
    try:
        payload_json = json.dumps(payload)
        payload_size = len(payload_json.encode('utf-8'))
        max_payload_size = 1024 * 1024  # 1MB limit
        if payload_size > max_payload_size:
            error_msg = f"payload size ({payload_size} bytes) exceeds maximum of {max_payload_size} bytes"
            logger.warning("Validation failed: %s", error_msg)
            return create_error_response("ValidationError", error_msg)
    except (TypeError, ValueError) as e:
        error_msg = "payload contains non-serializable data"
        logger.warning("Validation failed: %s", error_msg)
        return create_error_response("ValidationError", error_msg)
    
    broker_list = KAFKA_BROKERS_CNS.get("all")

    logger.info(f"Using Kafka brokers: {broker_list}")

    # Get credentials inside the function
    KAFKA_USERNAME, KAFKA_PASSWORD = await get_service_credentials()
    
    KAFKA_AUTH_CONFIG = {
        'security_protocol': 'SASL_SSL',
        'sasl_mechanism': 'PLAIN',
        'sasl_plain_username': KAFKA_USERNAME,
        'sasl_plain_password': KAFKA_PASSWORD,
        'ssl_context': ssl_context
    }

    if not KAFKA_AUTH_CONFIG['sasl_plain_username'] or not KAFKA_AUTH_CONFIG['sasl_plain_password']:
        logger.error("Kafka credentials not found!")
        return {"success": False, "result": None, "error": {"type": "AuthenticationError", "message": "Missing Kafka credentials"}}

    if not KAFKA_TOPIC_CNS:
        logger.error("Kafka topic not configured!")
        return {"success": False, "result": None, "error": {"type": "ConnectionError", "message": "The message queue is not properly configured. Please contact your administrator."}}

    try:
        producer = KafkaProducer(
            bootstrap_servers=broker_list,
            value_serializer=lambda v: json.dumps(v).encode('utf-8'),
            **KAFKA_AUTH_CONFIG
        )
        
        try:
            future = producer.send(KAFKA_TOPIC_CNS, value=payload)
            result = future.get(timeout=_CFG["kafka"].get("timeout", 60))
            producer.flush()
            logger.info("Message sent successfully")
            return {
                "success": True,
                "result": {
                    "brokers_used": broker_list,
                    "topic": KAFKA_TOPIC_CNS,
                    "partition": result.partition,
                    "offset": result.offset,
                    "timestamp": result.timestamp,
                    "send_result": str(result)
                },
                "error": None
            }
        except Exception as send_exc:
            logger.error("Error sending message to Kafka", exc_info=True)
            return {
                "success": False,
                "result": None,
                "error": {"type": "ConnectionError", "message": "Failed to send message to the queue. Please try again later."}
            }
        finally:
            producer.close()

    except Exception as e:
        logger.error("Kafka producer setup failed", exc_info=True)
        return {
            "success": False,
            "result": None,
            "error": {"type": "ConnectionError", "message": "Failed to establish a connection to the message queue. Please try again later."}
        }
    


