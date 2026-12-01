import asyncio
import base64
import binascii
import hashlib
import hmac
import json
import logging
import math
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from functools import wraps
from typing import Any, Callable

from flask import Blueprint, Response, current_app, jsonify, request, session
from prisma import Json, Prisma, errors as prisma_errors
from werkzeug.security import check_password_hash, generate_password_hash
from backend.authentication.email_service import (
    EmailConfigurationError,
    EmailDeliveryError,
    send_password_reset_code,
    send_email_message,
    send_verification_code,
)


api = Blueprint("database_api", __name__, url_prefix="/api/v1")
logger = logging.getLogger(__name__)

CUSTOMER_MENU_SUBCATEGORIES: dict[str, set[str]] = {
    "cakes": {"individual", "whole", "display", "customized", "wedding", "bundles"},
    "pastries": {"specialty", "customized"},
    "foods": {"burgers", "snacks", "bilao"},
    "meals": {"silog", "combos"},
    "beverages": {"milktea", "soda", "coffee", "shakes"},
}
CUSTOMER_MENU_CATEGORY_ALIASES = {
    "cake": "cakes",
    "whole cakes": "cakes",
    "slices": "cakes",
    "pastry": "pastries",
    "bread": "pastries",
    "breads": "pastries",
    "food": "foods",
    "meal": "meals",
    "beverage": "beverages",
}

RESOURCES: dict[str, dict[str, Any]] = {
    "branches": {
        "model": "branch",
        "id_type": int,
        "fields": {"name", "location", "description", "operatingHours", "imageUrl", "mapUrl", "phone", "email", "isActive", "canControlProductionStatus", "latitude", "longitude"},
        "permission": None,
    },
    "customers": {
        "model": "customer",
        "id_type": int,
        "fields": {
            "email", "phone", "name", "birthday", "address", "city",
            "postalCode", "preferredContactMethod", "isActive", "isBlocked",
            "blockedReason", "totalSpent", "orderCount", "customerSince",
            "lastOrderDate", "favoriteProducts", "specialRequests", "tags",
            "channel", "preferences",
        },
        "permission": "manage_customers",
    },
    "products": {
        "model": "product",
        "id_type": int,
        "fields": {
            "sku", "name", "description", "basePrice", "category",
            "subCategory", "imageUrl", "categoryId", "isActive", "cost",
            "classification", "tag", "ingredients", "allergens", "flavors",
            "showPOS", "showOnline", "allowCustomization",
        },
        "permission": "manage_inventory",
    },
    "portfolio-images": {
        "model": "portfolioimage",
        "id_type": int,
        "fields": {"title", "altText", "imageUrl", "sortOrder", "isActive"},
        "permission": None,
        "no_create": True,
    },
    "product-categories": {
        "model": "productcategory",
        "id_type": int,
        "fields": {
            "branchId", "name", "description", "color", "iconType",
            "sortOrder", "isActive",
        },
        "permission": "manage_inventory",
    },
    "branch-inventory": {
        "model": "branchinventory",
        "id_type": int,
        "fields": {"branchId", "productId", "quantity", "price", "lowStockThreshold"},
        "permission": "manage_inventory",
    },
    "inventory-lots": {
        "model": "inventorylot",
        "id_type": str,
        "fields": {
            "branchId", "productId", "itemName", "category", "batchCode",
            "quantity", "minStock", "unit", "receivedAt", "expiresAt", "unitPrice",
        },
        "permission": "manage_inventory",
    },
    "promotions": {
        "model": "promotion",
        "id_type": int,
        "fields": {
            "name", "description", "code", "discountType", "discountValue",
            "applicableProducts", "applicableBranches", "maxUses", "usedCount",
            "maxUsesPerCustomer", "startDate", "endDate", "isActive",
            "minOrderValue", "createdBy", "updatedBy",
        },
        "permission": "manage_promotions",
    },
    "orders": {
        "model": "order",
        "id_type": int,
        "fields": {
            "orderNumber", "referenceNumber", "orderType",
            "customerId", "branchId", "status", "productionStatus",
            "orderDate", "deliveryDate", "deliveryTime", "deliveryAddress",
            "deliveryCity", "deliveryPostalCode", "isPickup", "isForSomeoneElse",
            "recipientName", "recipientPhone", "recipientAddress", "giftMessage",
            "subtotal", "discountAmount", "promotionCode", "taxAmount",
            "totalAmount", "paymentMethod", "paymentStatus",
            "specialInstructions", "additionalInformation", "retouches",
            "rating", "feedback", "channel", "createdBy", "updatedBy",
        },
        "permission": "manage_orders",
        "no_create": True,
        "delete_read_only": True,
    },
    "order-items": {
        "model": "orderitem",
        "id_type": int,
        "fields": {
            "orderId", "productId", "customCakeRequestId", "quantity",
            "pricePerUnit", "subtotal", "customizations",
        },
        "permission": "manage_orders",
        "read_only": True,
    },
    "customization-options": {
        "model": "customizationoption",
        "id_type": str,
        "fields": {
            "step", "field", "value", "displayName", "description", "price",
            "count", "fulfillmentType",
            "location", "fee", "sortOrder", "isActive",
        },
        "permission": None,
    },
    "custom-cake-requests": {
        "model": "customcakerequest",
        "id_type": int,
        "fields": {
            "requestNumber", "customerId", "branchId", "contactName",
            "contactPhone", "contactEmail", "occasion", "theme", "structureType",
            "size", "sizePrice", "tierDimensions", "selectionBasePrice",
            "layers", "layersCount", "tiers", "tiersCount", "flavor",
            "baseFrosting", "outerFinish", "addOns", "stepNotes", "dedication",
            "requestedDate", "requestedTime", "fulfillmentMethod", "fulfillmentFee",
            "deliveryAddress", "isForSomeoneElse", "recipientName",
            "recipientContact", "recipientAddress", "giftMessage", "notes",
            "dueTime", "productionStage", "priority", "assignedStaffId",
            "internalNotes", "quotedTotal",
        },
        "permission": "manage_orders",
    },
    "inquiries": {
        "model": "inquiry",
        "id_type": str,
        "fields": {
            "customerId", "branchId", "customerName", "phone", "email",
            "eventDate", "summary", "type", "estimatedBudget", "status",
            "details", "notes",
        },
        "permission": "manage_orders",
    },
    "catering-bookings": {
        "model": "cateringbooking",
        "id_type": str,
        "fields": {
            "bookingNumber", "referenceNumber", "customerId", "branchId",
            "clientName", "phone", "email", "eventDate", "eventTime",
            "eventType", "packageId", "packageTitle", "venue", "guestCount",
            "fulfillmentMethod", "deliveryAddress", "isForSomeoneElse",
            "recipientName", "recipientContact", "recipientAddress",
            "giftMessage", "additionalInformation", "total", "confirmedPrice",
            "priceStatus", "deposit", "paymentMethod", "paymentStatus",
            "status", "bookingStatus", "notes", "menu", "inclusions",
            "unselectedInclusions", "staff", "checklist", "setupTime",
            "updatedBy",
        },
        "permission": "manage_orders",
    },
    "catering-packages": {
        "model": "cateringpackage",
        "id_type": str,
        "fields": {
            "category", "categoryLabel", "title", "description", "imageUrl",
            "pax", "price", "bookingOnly", "allowQuantityChanges", "itemIds",
            "includes", "priceOptions", "sortOrder", "isActive",
        },
        "permission": "manage_orders",
    },
    "staff": {
        "model": "staffmember",
        "id_type": str,
        "fields": {
            "branchId", "name", "role", "email", "phone",
            "emergencyContactName", "emergencyContactPhone", "access", "duty",
            "status", "lastLogin",
        },
        "permission": "manage_orders",
    },
    "staff-shifts": {
        "model": "staffshift",
        "id_type": str,
        "fields": {
            "staffId", "branchId", "date", "shiftType", "scheduledIn",
            "scheduledOut", "timeIn", "timeOut", "status", "isLate",
            "hours", "duty", "tasks", "notes", "overtimeApproved",
        },
        "permission": "manage_orders",
    },
    "branch-settings": {
        "model": "branchsettings",
        "id_type": int,
        "fields": {
            "branchId", "branchOpen", "operatingHours", "cutoffTime",
            "sameDayOrders", "capacities", "utilization", "announcement",
            "currentSlotId",
        },
        "permission": "manage_inventory",
    },
    "time-slots": {
        "model": "branchtimeslot",
        "id_type": str,
        "fields": {
            "branchId", "settingsId", "label", "startTime", "endTime",
            "capacity", "utilization", "isActive",
        },
        "permission": "manage_inventory",
    },
    "conversations": {
        "model": "conversation",
        "id_type": str,
        "fields": {
            "customerId", "branchId", "contactName", "contact", "email",
            "channel", "topic", "status", "isOnline", "isVip", "unreadCount",
            "filterType", "tag", "customerSince", "recentOrders", "internalNote",
        },
        "permission": "manage_orders",
    },
    "conversation-messages": {
        "model": "conversationmessage",
        "id_type": int,
        "fields": {"conversationId", "direction", "content", "sentAt"},
        "permission": "manage_orders",
    },
    "feedback": {
        "model": "customerfeedback",
        "id_type": str,
        "fields": {
            "customerId", "orderId", "branchId", "customerName", "rating",
            "message", "source", "status", "submittedAt",
        },
        "permission": "manage_customers",
    },
    "support-tickets": {
        "model": "supportticket",
        "id_type": str,
        "fields": {
            "customerId", "branchId", "author", "category", "priority",
            "subject", "description", "status", "submittedAt",
        },
        "permission": "manage_orders",
    },
    "support-replies": {
        "model": "supportticketreply",
        "id_type": int,
        "fields": {"ticketId", "author", "message"},
        "permission": "manage_orders",
    },
    "notifications": {
        "model": "notification",
        "id_type": str,
        "fields": {
            "branchId", "category", "categoryKey", "priority", "iconType",
            "title", "message", "isRead", "details", "actions", "createdAt",
        },
        "permission": "manage_orders",
    },
    "branch-reports": {
        "model": "branchdailyreport",
        "id_type": int,
        "fields": {"branchId", "reportDate", "managerName", "reportData"},
        "order_by": {"reportDate": "desc"},
        "permission": "view_reports",
    },
    "audit-logs": {
        "model": "auditlog",
        "id_type": int,
        "fields": {"action", "entity", "entityId", "changedBy", "branchId", "details"},
        "permission": "view_audit_logs",
        "read_only": True,
    },
    "custom-cake-reference-images": {
        "model": "customcakereferenceimage",
        "id_type": int,
        "fields": {"requestId", "storageKey", "fileName", "contentType"},
        "permission": "manage_orders",
    },
    "support-attachments": {
        "model": "supportticketattachment",
        "id_type": int,
        "fields": {"ticketId", "fileName", "storageKey", "contentType"},
        "permission": "manage_orders",
        "no_create": True,
        "delete_read_only": True,
    },
}

RELATION_FIELDS: dict[str, dict[str, tuple[str, str, bool]]] = {
    "branchinventory": {
        "branchId": ("branch", "id", False),
        "productId": ("product", "id", False),
    },
    "product": {"categoryId": ("catalogCategory", "id", True)},
    "productcategory": {"branchId": ("branch", "id", True)},
    "inventorylot": {
        "branchId": ("branch", "id", False),
        "productId": ("product", "id", True),
    },
    "order": {
        "customerId": ("customer", "id", False),
        "branchId": ("branch", "id", False),
    },
    "orderitem": {
        "orderId": ("order", "id", False),
        "productId": ("product", "id", True),
        "customCakeRequestId": ("customCakeRequest", "id", True),
    },
    "customcakerequest": {
        "customerId": ("customer", "id", True),
        "branchId": ("branch", "id", True),
        "assignedStaffId": ("assignedStaff", "id", True),
    },
    "customcakereferenceimage": {"requestId": ("request", "id", False)},
    "inquiry": {
        "customerId": ("customer", "id", True),
        "branchId": ("branch", "id", True),
    },
    "cateringbooking": {
        "customerId": ("customer", "id", True),
        "branchId": ("branch", "id", True),
    },
    "staffmember": {"branchId": ("branch", "id", True)},
    "staffshift": {
        "staffId": ("staff", "id", False),
        "branchId": ("branch", "id", True),
    },
    "branchsettings": {"branchId": ("branch", "id", False)},
    "branchtimeslot": {
        "branchId": ("branch", "id", False),
        "settingsId": ("settings", "id", True),
    },
    "conversation": {
        "customerId": ("customer", "id", True),
        "branchId": ("branch", "id", True),
    },
    "conversationmessage": {"conversationId": ("conversation", "id", False)},
    "customerfeedback": {
        "customerId": ("customer", "id", True),
        "orderId": ("order", "id", True),
        "branchId": ("branch", "id", True),
    },
    "supportticket": {
        "customerId": ("customer", "id", True),
        "branchId": ("branch", "id", True),
    },
    "supportticketreply": {"ticketId": ("ticket", "id", False)},
    "supportticketattachment": {"ticketId": ("ticket", "id", False)},
    "notification": {"branchId": ("branch", "id", True)},
    "branchdailyreport": {"branchId": ("branch", "id", False)},
}

JSON_FIELDS: dict[str, set[str]] = {
    "customer": {"preferences"},
    "branchsettings": {"operatingHours", "capacities", "utilization"},
    "order": {"retouches"},
    "cateringbooking": {"menu", "inclusions", "unselectedInclusions", "staff", "checklist"},
    "cateringpackage": {"includes", "priceOptions", "itemIds"},
    "inquiry": {"details"},
    "staffmember": {"access"},
    "staffshift": {"tasks"},
    "conversation": {"recentOrders"},
    "notification": {"details", "actions"},
    "branchdailyreport": {"reportData"},
    "product": {"classification", "ingredients", "flavors"},
}

BRANCH_WHERE: dict[str, Callable[[int], dict[str, Any]]] = {
    "branch": lambda branch_id: {"id": branch_id},
    "branchinventory": lambda branch_id: {"branchId": branch_id},
    "productcategory": lambda branch_id: {"OR": [
        {"branchId": branch_id},
        {"branchId": None},
    ]},
    "inventorylot": lambda branch_id: {"branchId": branch_id},
    "product": lambda branch_id: {
        "branchInventories": {"some": {"branchId": branch_id}},
    },
    "order": lambda branch_id: {"branchId": branch_id},
    "orderitem": lambda branch_id: {"order": {"is": {"branchId": branch_id}}},
    "customcakerequest": lambda branch_id: {"branchId": branch_id},
    "customcakereferenceimage": lambda branch_id: {
        "request": {"is": {"branchId": branch_id}},
    },
    "inquiry": lambda branch_id: {"branchId": branch_id},
    "cateringbooking": lambda branch_id: {"branchId": branch_id},
    "staffmember": lambda branch_id: {"branchId": branch_id},
    "staffshift": lambda branch_id: {"branchId": branch_id},
    "branchsettings": lambda branch_id: {"branchId": branch_id},
    "branchtimeslot": lambda branch_id: {"branchId": branch_id},
    "conversation": lambda branch_id: {"branchId": branch_id},
    "conversationmessage": lambda branch_id: {
        "conversation": {"is": {"branchId": branch_id}},
    },
    "customerfeedback": lambda branch_id: {"branchId": branch_id},
    "supportticket": lambda branch_id: {"branchId": branch_id},
    "supportticketreply": lambda branch_id: {
        "ticket": {"is": {"branchId": branch_id}},
    },
    "supportticketattachment": lambda branch_id: {
        "ticket": {"is": {"branchId": branch_id}},
    },
    "notification": lambda branch_id: {"OR": [
        {"branchId": branch_id},
        {"branchId": None},
    ]},
    "branchdailyreport": lambda branch_id: {"branchId": branch_id},
    "auditlog": lambda branch_id: {"branchId": branch_id},
    "customer": lambda branch_id: {
        "orders": {"some": {"branchId": branch_id}},
    },
    "promotion": lambda branch_id: {
        "applicableBranches": {"has": branch_id},
    },
}


def _prepare_model_data(
    model_name: str,
    data: dict[str, Any],
    *,
    creating: bool,
) -> dict[str, Any]:
    prepared = dict(data)
    date_fields = {
        "birthday", "receivedAt", "expiresAt", "date", "reportDate",
        "requestedDate", "eventDate",
    }
    datetime_fields = {
        "deliveryDate", "submittedAt", "heldAt", "resumedAt", "lastOrderDate",
        "sentAt", "startDate", "endDate",
    }
    if model_name == "customer":
        datetime_fields.add("customerSince")
    if model_name == "cateringbooking":
        for field in ("eventTime", "setupTime"):
            if field in prepared:
                prepared[field] = _normalize_catering_time(prepared[field], field)
    for field in (date_fields | datetime_fields) & prepared.keys():
        value = prepared[field]
        if value is None:
            continue
        if isinstance(value, datetime):
            continue
        if isinstance(value, date):
            prepared[field] = datetime.combine(value, datetime.min.time(), tzinfo=timezone.utc)
            continue
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{field} must be a valid date")
        try:
            if field in date_fields:
                parsed_date = date.fromisoformat(value.strip()[:10])
                prepared[field] = datetime.combine(parsed_date, datetime.min.time(), tzinfo=timezone.utc)
            else:
                try:
                    prepared[field] = datetime.fromisoformat(value.replace("Z", "+00:00"))
                except ValueError:
                    prepared[field] = datetime.combine(
                        date.fromisoformat(value.strip()[:10]),
                        datetime.min.time(),
                        tzinfo=timezone.utc,
                    )
        except ValueError as error:
            raise ValueError(f"{field} must be a valid ISO date") from error
    for foreign_key, (relation, id_field, optional) in RELATION_FIELDS.get(model_name, {}).items():
        if foreign_key not in prepared:
            continue
        related_id = prepared.pop(foreign_key)
        if related_id is None:
            if creating:
                continue
            if not optional:
                raise ValueError(f"{foreign_key} cannot be cleared")
            prepared[relation] = {"disconnect": True}
        else:
            prepared[relation] = {"connect": {id_field: related_id}}

    for field in JSON_FIELDS.get(model_name, set()):
        if field in prepared and prepared[field] is not None:
            prepared[field] = Json(prepared[field])
        elif field in prepared and creating:
            prepared.pop(field)
    return prepared


def _normalize_catering_time(value: Any, field: str) -> str | None:
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise ValueError(f"{field} must be a valid time")

    text = value.strip()
    twelve_hour = re.fullmatch(
        r"(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)",
        text,
        flags=re.IGNORECASE,
    )
    if twelve_hour:
        hour = int(twelve_hour.group(1)) % 12
        if twelve_hour.group(3).upper() == "PM":
            hour += 12
        minute = twelve_hour.group(2)
    else:
        twenty_four_hour = re.fullmatch(r"([01]\d|2[0-3]):([0-5]\d)", text)
        if not twenty_four_hour:
            raise ValueError(f"{field} must use h:mm AM/PM format")
        hour = int(twenty_four_hour.group(1))
        minute = twenty_four_hour.group(2)

    meridiem = "PM" if hour >= 12 else "AM"
    display_hour = hour % 12 or 12
    return f"{display_hour}:{minute} {meridiem}"


def _branch_id_for_identity(identity: dict[str, Any]) -> int | None:
    if identity["role"] == "admin":
        branch_id = identity.get("branchId")
        if not isinstance(branch_id, int):
            raise ValueError("This admin account has no assigned branch")
        return branch_id
    selected_branch = session.get("selected_branch_id")
    return selected_branch if isinstance(selected_branch, int) else None


def _refresh_admin_identity(identity: dict[str, Any]) -> bool:
    if identity.get("role") != "admin":
        return True

    async def load_admin(client: Prisma):
        return await client.admin.find_unique(where={"id": identity["id"]})

    account = _db(load_admin)
    if account is None or not account.isActive or account.assignedBranchId is None:
        session.clear()
        return False
    identity["email"] = account.email
    identity["branchId"] = account.assignedBranchId
    identity["permissions"] = account.permissions
    identity["mustChangePassword"] = account.mustChangePassword
    session["identity"] = identity
    return True


def _branch_filter_for_model(
    model_name: str,
    branch_id: int | None,
) -> dict[str, Any]:
    if branch_id is None:
        return {}
    filter_factory = BRANCH_WHERE.get(model_name)
    if filter_factory is None:
        return {}
    return filter_factory(branch_id)


def _order_products_available_at_branch(
    product_ids: set[int],
    inventory_rows: list[Any],
    branch_id: int,
) -> set[int]:
    branches_by_product: dict[int, set[int]] = {}
    for row in inventory_rows:
        branches_by_product.setdefault(row.productId, set()).add(row.branchId)
    return {
        product_id
        for product_id in product_ids
        if product_id not in branches_by_product
        or branch_id in branches_by_product[product_id]
    }


BRANCH_RELATION_FIELDS: dict[str, dict[str, str]] = {
    "staffshift": {"staffId": "staffmember"},
    "branchtimeslot": {"settingsId": "branchsettings"},
    "conversationmessage": {"conversationId": "conversation"},
    "supportticketreply": {"ticketId": "supportticket"},
    "supportticketattachment": {"ticketId": "supportticket"},
    "customcakereferenceimage": {"requestId": "customcakerequest"},
    "customcakerequest": {"assignedStaffId": "staffmember"},
    "customerfeedback": {"orderId": "order"},
}


async def _validate_branch_relations(
    client: Prisma,
    model_name: str,
    data: dict[str, Any],
    branch_id: int | None,
) -> None:
    if branch_id is None:
        return
    for field, related_model_name in BRANCH_RELATION_FIELDS.get(model_name, {}).items():
        related_id = data.get(field)
        if related_id is None:
            continue
        related = await getattr(client, related_model_name).find_first(
            where={"id": related_id, "branchId": branch_id}
        )
        if related is None:
            raise ValueError(f"{field} must reference a record in the selected branch")


async def _write_audit_log(
    client: Prisma,
    identity: dict[str, Any],
    action: str,
    entity: str,
    entity_id: int | str,
    branch_id: int | None,
    details: dict[str, Any],
) -> None:
    audit_details = {
        **details,
        "actorRole": identity["role"],
        "ipAddress": request.remote_addr,
        "userAgent": request.user_agent.string[:512],
        "recordedAt": datetime.now().astimezone().isoformat(),
    }
    await client.auditlog.create(data={
        "action": action,
        "entity": entity,
        "entityId": str(entity_id),
        "changedBy": identity.get("email", "unknown"),
        "branchId": branch_id,
        "details": json.dumps(audit_details, separators=(",", ":"), default=str),
    })


import threading

_DB_LOOP: asyncio.AbstractEventLoop | None = None
_DB_THREAD: threading.Thread | None = None
_DB_INIT_LOCK = threading.Lock()
_DB_CLIENT: Prisma | None = None
_DB_CLIENT_LOCK: asyncio.Lock | None = None


def _ensure_db_loop() -> asyncio.AbstractEventLoop:
    global _DB_LOOP, _DB_THREAD
    if _DB_LOOP is not None and _DB_LOOP.is_running():
        return _DB_LOOP
    with _DB_INIT_LOCK:
        if _DB_LOOP is not None and _DB_LOOP.is_running():
            return _DB_LOOP
        loop = asyncio.new_event_loop()
        ready = threading.Event()

        def _runner() -> None:
            asyncio.set_event_loop(loop)
            ready.set()
            loop.run_forever()

        thread = threading.Thread(target=_runner, name="prisma-db-loop", daemon=True)
        thread.start()
        ready.wait()
        _DB_LOOP = loop
        _DB_THREAD = thread
        return loop


async def _get_shared_client() -> Prisma:
    global _DB_CLIENT, _DB_CLIENT_LOCK
    if _DB_CLIENT_LOCK is None:
        _DB_CLIENT_LOCK = asyncio.Lock()
    async with _DB_CLIENT_LOCK:
        if _DB_CLIENT is None or not _DB_CLIENT.is_connected():
            client = Prisma()
            await client.connect()
            _DB_CLIENT = client
        return _DB_CLIENT


async def _reset_shared_client() -> None:
    global _DB_CLIENT, _DB_CLIENT_LOCK
    if _DB_CLIENT_LOCK is None:
        return
    async with _DB_CLIENT_LOCK:
        if _DB_CLIENT is not None:
            try:
                if _DB_CLIENT.is_connected():
                    await _DB_CLIENT.disconnect()
            except Exception:
                pass
            _DB_CLIENT = None


def _is_transient_db_error(exc: BaseException) -> bool:
    name = type(exc).__name__.lower()
    msg = str(exc).lower()
    return any(
        token in name or token in msg
        for token in (
            "engineconnectionerror",
            "clientnotconnected",
            "connecterror",
            "connection pool",
            "can't reach database",
            "closed",
            "broken pipe",
            "timed out fetching",
        )
    )


async def _run_db(operation: Callable[[Prisma], Any]) -> Any:
    last_exc: BaseException | None = None
    for attempt in range(2):
        try:
            client = await _get_shared_client()
            return await operation(client)
        except Exception as exc:
            last_exc = exc
            if attempt == 0 and _is_transient_db_error(exc):
                logger.warning("Transient Prisma connection error (%s); reconnecting once", type(exc).__name__)
                await _reset_shared_client()
                continue
            raise
    assert last_exc is not None
    raise last_exc


def _db(operation: Callable[[Prisma], Any]) -> Any:
    loop = _ensure_db_loop()
    return asyncio.run_coroutine_threadsafe(_run_db(operation), loop).result()


def _serialize(value: Any) -> Any:
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, list):
        return [_serialize(item) for item in value]
    if isinstance(value, dict):
        return {key: _serialize(item) for key, item in value.items()}
    if hasattr(value, "dict"):
        return _serialize(value.dict())
    return value


def _add_product_image_urls(
    products: list[dict[str, Any]],
    product_images: list[dict[str, Any]] | None = None,
) -> None:
    images_by_product_id: dict[int, list[dict[str, Any]]] = {}
    if product_images is not None:
        for image in product_images:
            images_by_product_id.setdefault(image["productId"], []).append(image)

    for product in products:
        image_urls = []
        if product.get("imageUrl"):
            image_urls.append(product["imageUrl"])
        images = sorted(
            (
                images_by_product_id.get(product["id"], [])
                if product_images is not None
                else product.pop("productImages", []) or []
            ),
            key=lambda image: (image.get("sortOrder", 0), image.get("id", 0)),
        )
        for image in images:
            image_url = f"/product-images/{image['id']}/image"
            if not any(
                existing == image_url or existing.endswith(image_url)
                for existing in image_urls
            ):
                image_urls.append(image_url)
        product["imageUrls"] = image_urls


async def _load_product_images(
    client: Prisma,
    product_ids: list[int],
) -> list[dict[str, Any]]:
    if not product_ids:
        return []
    placeholders = ", ".join(
        f"${index}" for index in range(1, len(product_ids) + 1)
    )
    return await client.query_raw(
        'SELECT "id", "productId", "sortOrder" FROM "ProductImage" '
        f'WHERE "productId" IN ({placeholders})',
        *product_ids,
    )


def _strip_customer_secrets(customer: dict[str, Any]) -> None:
    for field in (
        "passwordHash",
        "emailVerificationCodeHash",
        "emailVerificationExpiresAt",
        "emailVerificationSentAt",
        "emailVerificationAttempts",
        "passwordResetCodeHash",
        "passwordResetExpiresAt",
        "passwordResetSentAt",
        "passwordResetAttempts",
    ):
        customer.pop(field, None)


def _json_error(message: str, status: int):
    return jsonify({"error": message}), status


def _password_reset_code_hash(customer_id: int, code: str) -> str:
    secret_key = current_app.secret_key
    if not secret_key:
        raise RuntimeError("Password reset requires a configured session key")
    if isinstance(secret_key, str):
        secret_key = secret_key.encode("utf-8")
    return hmac.new(
        secret_key,
        f"password-reset:{customer_id}:{code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _require_csrf():
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return None
    expected = session.get("csrf_token")
    provided = request.headers.get("X-CSRF-Token")
    if not expected or not provided or not secrets.compare_digest(expected, provided):
        return _json_error("Invalid CSRF token", 403)
    return None


def _current_identity() -> dict[str, Any] | None:
    identity = session.get("identity")
    return identity if isinstance(identity, dict) else None


def _authenticated(roles: set[str] | None = None):
    def decorate(handler):
        @wraps(handler)
        def wrapped(*args, **kwargs):
            identity = _current_identity()
            if identity is None:
                return _json_error("Authentication required", 401)
            if roles is not None and identity.get("role") not in roles:
                return _json_error("Insufficient permissions", 403)
            if identity.get("role") == "customer" and identity.get("id"):
                try:
                    async def _check_active(client: Prisma):
                        return await client.customer.find_unique(
                            where={"id": int(identity["id"])},
                        )
                    cust = _db(_check_active)
                    if cust is None or not cust.isActive or cust.isBlocked:
                        session.clear()
                        return _json_error("Your account has been suspended. Please contact the bakery.", 403)
                except Exception:
                    logger.exception("Could not verify customer account status")
            elif identity.get("role") == "admin" and identity.get("id"):
                try:
                    async def _check_admin_active(client: Prisma):
                        adm = await client.admin.find_unique(where={"id": int(identity["id"])})
                        if adm is None or not adm.isActive:
                            return False
                        if adm.assignedBranchId is not None:
                            br = await client.branch.find_unique(where={"id": int(adm.assignedBranchId)})
                            if br is None or not br.isActive:
                                return False
                        return True
                    if not _db(_check_admin_active):
                        session.clear()
                        return _json_error("Your branch admin account or branch is no longer active.", 401)
                except Exception:
                    logger.exception("Could not verify admin account status")
            csrf_error = _require_csrf()
            if csrf_error:
                return csrf_error
            return handler(*args, **kwargs)
        return wrapped
    return decorate


def _login_result(identity: dict[str, Any]):
    session.clear()
    session["identity"] = identity
    session["csrf_token"] = secrets.token_urlsafe(32)
    return jsonify({"user": identity, "csrfToken": session["csrf_token"]})


@api.get("/healthz")
def healthcheck():
    try:
        _db(lambda client: client.query_raw("SELECT 1"))
    except Exception:
        logger.exception("Database health check failed")
        return _json_error("Database is unavailable", 503)
    return jsonify({"status": "ok", "database": "ok"})


def _public_review_data(reviews: list[Any]) -> list[dict[str, Any]]:
    result = []
    for review in reviews:
        if review.rating is None or not (review.message or "").strip():
            continue
        order = getattr(review, "order", None)
        product_ids = []
        product_name = None
        product_image = None
        if order and getattr(order, "items", None):
            for it in order.items:
                prod = getattr(it, "product", None)
                if prod:
                    product_ids.append(str(prod.sku or prod.id))
                    if product_name is None:
                        product_name = prod.name
                        product_image = prod.imageUrl
        result.append({
            "id": review.id,
            "orderId": review.orderId,
            "productIds": product_ids,
            "productId": product_ids[0] if product_ids else "",
            "productName": product_name or "",
            "productImage": product_image or "",
            "name": (review.customerName or "").strip().split()[0]
            if (review.customerName or "").strip()
            else "Customer",
            "rating": review.rating,
            "message": review.message,
            "submittedAt": review.submittedAt,
        })
    return result


def _is_promo_active_now(promo, now_utc: datetime) -> bool:
    if not getattr(promo, "isActive", True):
        return False
    s_dt = getattr(promo, "startDate", None)
    e_dt = getattr(promo, "endDate", None)
    if s_dt is not None:
        s_cmp = s_dt.replace(tzinfo=timezone.utc) if s_dt.tzinfo is None else s_dt
        if now_utc < s_cmp:
            return False
    if e_dt is not None:
        e_cmp = e_dt.replace(tzinfo=timezone.utc) if e_dt.tzinfo is None else e_dt
        if e_cmp.hour == 0 and e_cmp.minute == 0 and e_cmp.second == 0:
            e_cmp = e_cmp + timedelta(days=1) - timedelta(seconds=1)
        if now_utc > e_cmp:
            return False
    return True


def _promo_targets_from_record(promo) -> list[str]:
    desc = str(getattr(promo, "description", "") or "").strip()
    if desc:
        return [part.strip().lower() for part in desc.split(",") if part.strip()]
    return []


def _compute_best_promo_discount(
    promos,
    subtotal: Decimal,
    candidate_targets: list[str],
    now_utc: datetime,
) -> Decimal:
    norm_candidates = {str(c).strip().lower() for c in candidate_targets if str(c or "").strip()}
    best_discount = Decimal("0.00")
    for promo in promos:
        if not _is_promo_active_now(promo, now_utc):
            continue
        targets = _promo_targets_from_record(promo)
        if targets and "all offerings" not in targets:
            if not (norm_candidates & set(targets)):
                continue
        val = Decimal(str(getattr(promo, "discountValue", 0) or 0))
        if val <= 0:
            continue
        d_type = str(getattr(promo, "discountType", "percentage") or "percentage").strip().lower()
        if d_type in {"fixed", "amount", "flat"}:
            disc = min(subtotal, val)
        else:
            pct = min(Decimal("100"), val)
            disc = subtotal * pct / Decimal("100")
        disc = disc.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if disc > best_discount:
            best_discount = disc
    return best_discount


@api.get("/public/feedback")
def public_feedback():
    async def load_feedback(client: Prisma):
        return await client.customerfeedback.find_many(
            where={
                "rating": {"not": None},
                "NOT": {"status": {"in": ["hidden", "rejected"]}},
            },
            include={"order": {"include": {"items": {"include": {"product": True}}}}},
            order=[{"rating": "desc"}, {"submittedAt": "desc"}],
        )

    try:
        reviews = _db(load_feedback)
        return jsonify({"reviews": _serialize(_public_review_data(reviews))})
    except Exception:
        logger.exception("Could not load customer reviews")
        return _json_error("Could not load customer reviews", 500)


@api.get("/customer/reviews")
@_authenticated({"customer"})
def customer_reviews():
    identity = _current_identity()

    async def load_customer_reviews(client: Prisma):
        return await client.customerfeedback.find_many(
            where={"customerId": identity["id"], "rating": {"not": None}},
            include={"order": {"include": {"items": {"include": {"product": True}}}}},
            order={"submittedAt": "desc"},
        )

    try:
        reviews = _db(load_customer_reviews)
        return jsonify({"reviews": _serialize(_public_review_data(reviews))})
    except Exception:
        logger.exception("Could not load customer's own reviews")
        return _json_error("Could not load your reviews", 500)


@api.get("/catalog")
def public_catalog():
    requested_branch_id = request.args.get("branchId")
    branch_id = None
    if requested_branch_id is not None:
        try:
            branch_id = int(requested_branch_id)
        except ValueError:
            return _json_error("branchId must be an integer", 400)
        if branch_id <= 0:
            return _json_error("branchId must be a positive integer", 400)

    async def load_catalog(client: Prisma):
        await _ensure_default_catering_packages(client)
        product_where: dict[str, Any] = {"isActive": True, "showOnline": True}
        (
            products,
            categories,
            portfolio_images,
            options,
            branches,
            catering_packages,
            completed_order_items,
            customer_feedback,
            promotions,
        ) = await asyncio.gather(
            client.product.find_many(where=product_where),
            client.productcategory.find_many(where={"isActive": True}),
            client.portfolioimage.find_many(
                where={"isActive": True},
                order={"sortOrder": "asc"},
            ),
            client.customizationoption.find_many(
                where={"isActive": True},
            ),
            client.branch.find_many(where={"isActive": True}, include={"settings": True}, order={"id": "asc"}),
            client.cateringpackage.find_many(
                where={"isActive": True},
            ),
            client.orderitem.find_many(
                where={"order": {"is": {"status": "completed"}}},
            ),
            client.customerfeedback.find_many(
                where={
                    "rating": {"not": None},
                    "NOT": {"status": {"in": ["hidden", "rejected"]}},
                },
                order=[{"rating": "desc"}, {"submittedAt": "desc"}],
            ),
            client.promotion.find_many(
                where={"isActive": True},
            ),
        )
        inventory_rows = []
        if products:
            product_ids = [product.id for product in products]
            placeholders = ", ".join(
                f"${index}" for index in range(1, len(product_ids) + 1)
            )
            inventory_rows = await client.query_raw(
                'SELECT "productId", "branchId", "quantity" '
                'FROM "BranchInventory" '
                f'WHERE "productId" IN ({placeholders})',
                *product_ids,
            )
        inventory_by_product: dict[int, dict[int, int]] = {}
        for inventory in inventory_rows:
            inventory_by_product.setdefault(inventory["productId"], {})[
                inventory["branchId"]
            ] = inventory["quantity"]

        product_images = []
        if products:
            product_ids = [product.id for product in products]
            placeholders = ", ".join(
                f"${index}" for index in range(1, len(product_ids) + 1)
            )
            product_images = await client.query_raw(
                'SELECT "id", "productId", "sortOrder" FROM "ProductImage" '
                f'WHERE "productId" IN ({placeholders})',
                *product_ids,
            )
        options.sort(key=lambda option: (option.step, option.sortOrder))
        catering_packages.sort(key=lambda package: package.sortOrder)
        sold_counts: dict[int, int] = {}
        for item in completed_order_items:
            if item.productId is not None:
                sold_counts[item.productId] = sold_counts.get(item.productId, 0) + item.quantity
        product_data = _serialize(products)
        active_branches = [
            {"id": branch.id, "name": branch.name}
            for branch in branches
        ]
        if branch_id is not None:
            product_data = [
                product
                for product in product_data
                if product["id"] not in inventory_by_product
                or inventory_by_product[product["id"]].get(branch_id, 0) > 0
            ]
        for product in product_data:
            inventory_by_branch = inventory_by_product.get(product["id"], {})
            product["branchAvailability"] = (
                [
                    {
                        "branchId": branch["id"],
                        "branchName": branch["name"],
                        "quantity": inventory_by_branch.get(branch["id"], 0),
                        "available": inventory_by_branch.get(branch["id"], 0) > 0,
                    }
                    for branch in active_branches
                ]
                if product["id"] in inventory_by_product
                else None
            )
        _add_product_image_urls(product_data, _serialize(product_images))
        portfolio_data = _serialize(portfolio_images)
        if branch_id is not None and not any(
            branch.id == branch_id for branch in branches
        ):
            return None
        for product in product_data:
            product["soldCount"] = sold_counts.get(product["id"], 0)
            product["tags"] = [product["tag"]] if product.get("tag") else []
        for image in portfolio_data:
            if image.get("imageData"):
                image["imageUrl"] = f"/portfolio-images/{image['id']}/image"
            image.pop("imageData", None)
            image.pop("contentType", None)
        now_utc = datetime.now(timezone.utc)
        active_promotions = [p for p in promotions if _is_promo_active_now(p, now_utc)]
        return {
            "products": product_data,
            "categories": categories,
            "portfolioImages": portfolio_data,
            "customizationOptions": options,
            "branches": branches,
            "cateringPackages": catering_packages,
            "promotions": active_promotions,
            "reviews": _public_review_data(customer_feedback),
        }

    try:
        catalog = _db(load_catalog)
        if catalog is None:
            return _json_error("Selected branch is unavailable", 404)
        return jsonify(_serialize(catalog))
    except Exception:
        logger.exception("Could not load the customer catalog")
        return _json_error("Could not load catalog data", 500)


@api.get("/portfolio-images/<int:image_id>/image")
def public_portfolio_image(image_id: int):
    async def load_image(client: Prisma):
        image = await client.portfolioimage.find_first(
            where={"id": image_id, "isActive": True}
        )
        return image

    try:
        image = _db(load_image)
    except Exception:
        logger.exception("Could not load portfolio image %s", image_id)
        return _json_error("Could not load portfolio image", 500)
    if image is None or not image.imageData or not image.contentType:
        return _json_error("Portfolio image not found", 404)
    try:
        image_bytes = base64.b64decode(image.imageData, validate=True)
    except (binascii.Error, ValueError):
        logger.error("Stored portfolio image %s has invalid image data", image_id)
        return _json_error("Portfolio image is unavailable", 500)
    response = Response(image_bytes, mimetype=image.contentType)
    response.headers["Cache-Control"] = "public, max-age=3600"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@api.get("/product-images/<int:image_id>/image")
def public_product_image(image_id: int):
    async def load_image(client: Prisma):
        return await client.productimage.find_unique(where={"id": image_id})

    try:
        image = _db(load_image)
    except Exception:
        logger.exception("Could not load product image %s", image_id)
        return _json_error("Could not load product image", 500)
    if image is None:
        return _json_error("Product image not found", 404)
    try:
        image_bytes = base64.b64decode(image.imageData, validate=True)
    except (binascii.Error, ValueError):
        logger.error("Stored product image %s has invalid image data", image_id)
        return _json_error("Product image is unavailable", 500)
    response = Response(image_bytes, mimetype=image.contentType)
    response.headers["Cache-Control"] = "public, max-age=3600"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@api.post("/admin/products/<string:sku>/images")
def upload_product_image(sku: str):
    permission_error = _authorize_resource(RESOURCES["inventory-lots"], write=True)
    if permission_error:
        return permission_error
    identity = _current_identity()
    branch_id = None
    if identity["role"] == "admin":
        try:
            branch_id = _branch_id_for_identity(identity)
        except ValueError as error:
            return _json_error(str(error), 403)
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    if request.content_length is not None and request.content_length > 3 * 1024 * 1024:
        return _json_error("Product images must be no larger than 2 MB", 413)

    upload = request.files.get("image")
    if upload is None:
        return _json_error("Choose an image to upload", 400)
    content_type = upload.mimetype.lower()
    allowed_types = {"image/jpeg", "image/png", "image/gif", "image/webp"}
    if content_type not in allowed_types:
        return _json_error("Upload a JPEG, PNG, GIF, or WebP image", 400)
    image_bytes = upload.stream.read(2 * 1024 * 1024 + 1)
    if not image_bytes or len(image_bytes) > 2 * 1024 * 1024:
        return _json_error("Product images must be no larger than 2 MB", 400)
    signature_matches = {
        "image/jpeg": image_bytes.startswith(b"\xff\xd8\xff"),
        "image/png": image_bytes.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/gif": image_bytes.startswith((b"GIF87a", b"GIF89a")),
        "image/webp": image_bytes.startswith(b"RIFF") and image_bytes[8:12] == b"WEBP",
    }
    if not signature_matches[content_type]:
        return _json_error("The uploaded file does not match its image type", 400)

    async def create_product_image(client: Prisma):
        product = await client.product.find_unique(
            where={"sku": sku},
            include={
                "branchInventories": {"select": {"branchId": True}},
            },
        )
        if product is None:
            return "missing", None
        if identity["role"] == "admin" and (
            not product.branchInventories
            or any(item.branchId != branch_id for item in product.branchInventories)
        ):
            return "forbidden", None
        product_images = await _load_product_images(client, [product.id])
        image_count = len(product_images)
        primary_is_uploaded_image = any(
            str(product.imageUrl or "").endswith(
                f"/product-images/{image['id']}/image"
            )
            for image in product_images
        )
        image_count += int(bool(product.imageUrl) and not primary_is_uploaded_image)
        if image_count >= 5:
            return "limit", None
        image = await client.productimage.create(data={
            "productId": product.id,
            "imageData": base64.b64encode(image_bytes).decode("ascii"),
            "contentType": content_type,
            "sortOrder": image_count,
        })
        return "created", image

    try:
        status, image = _db(create_product_image)
    except Exception:
        logger.exception("Could not save product image for SKU %s", sku)
        return _json_error("Could not save product image", 500)
    if status == "missing":
        return _json_error("Product not found", 404)
    if status == "forbidden":
        return _json_error("This product is not exclusive to your assigned branch", 403)
    if status == "limit":
        return _json_error("A product may have no more than 5 images", 400)
    return jsonify({
        "imageUrl": f"/product-images/{image.id}/image",
        "sortOrder": image.sortOrder,
    }), 201


@api.post("/admin/branch-inventory/receive")
def receive_branch_inventory():
    permission_error = _authorize_resource(RESOURCES["inventory-lots"], write=True)
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    data = request.get_json(silent=True)
    supported_fields = {
        "productId", "newProduct", "batchCode", "quantity", "minStock",
        "unit", "receivedAt", "expiresAt", "unitPrice",
    }
    if not isinstance(data, dict) or set(data) - supported_fields:
        return _json_error("A valid product delivery is required", 400)
    product_id = data.get("productId")
    new_product = data.get("newProduct")
    if (product_id is None) == (new_product is None):
        return _json_error("Select an existing product or provide a new product", 400)
    if product_id is not None and (
        type(product_id) is not int or product_id <= 0
    ):
        return _json_error("productId must be a positive integer", 400)
    if new_product is not None:
        product_fields = {"sku", "name", "category", "basePrice", "description"}
        if (
            not isinstance(new_product, dict)
            or set(new_product) - product_fields
            or not {"sku", "name", "category", "basePrice"} <= set(new_product)
        ):
            return _json_error("New product details are invalid", 400)
        sku = new_product["sku"]
        name = new_product["name"]
        category = new_product["category"]
        description = new_product.get("description", "")
        if (
            not isinstance(sku, str)
            or not re.fullmatch(r"[A-Za-z0-9._-]{1,40}", sku.strip())
            or not isinstance(name, str)
            or not name.strip()
            or len(name.strip()) > 120
            or not isinstance(category, str)
            or not category.strip()
            or len(category.strip()) > 60
            or not isinstance(description, str)
            or len(description) > 1000
        ):
            return _json_error("Enter a valid product SKU, name, category, and description", 400)
        try:
            base_price = Decimal(str(new_product["basePrice"]))
        except (InvalidOperation, TypeError, ValueError):
            return _json_error("Product price must be a valid amount", 400)
        if not base_price.is_finite() or not Decimal("0") < base_price <= Decimal("1000000"):
            return _json_error("Product price must be between 0 and 1,000,000", 400)
        new_product_data = {
            "sku": sku.strip(),
            "name": name.strip(),
            "category": category.strip(),
            "description": description.strip() or None,
            "basePrice": base_price.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
            "isActive": True,
            "showOnline": True,
            "showPOS": True,
        }
    else:
        new_product_data = None

    quantity = data.get("quantity")
    raw_min_stock = data.get("minStock")
    min_stock_provided = raw_min_stock is not None
    min_stock = raw_min_stock if min_stock_provided else 5
    if type(quantity) is not int or not 1 <= quantity <= 100000:
        return _json_error("Quantity must be an integer between 1 and 100,000", 400)
    if type(min_stock) is not int or not 0 <= min_stock <= 100000:
        return _json_error("Minimum stock must be an integer between 0 and 100,000", 400)
    batch_code = data.get("batchCode")
    unit = data.get("unit") or "pcs"
    received_at = data.get("receivedAt")
    expires_at = data.get("expiresAt")
    if not isinstance(batch_code, str) or not batch_code.strip() or len(batch_code.strip()) > 80:
        return _json_error("Batch code must be between 1 and 80 characters", 400)
    if not isinstance(unit, str) or not unit.strip() or len(unit.strip()) > 20:
        return _json_error("A valid inventory unit is required", 400)
    if not isinstance(received_at, str):
        return _json_error("Received date must be a valid ISO date", 400)
    try:
        date.fromisoformat(received_at)
        if expires_at:
            date.fromisoformat(expires_at)
    except (TypeError, ValueError):
        return _json_error("Received and expiry dates must be valid ISO dates", 400)
    if expires_at and expires_at < received_at:
        return _json_error("Expiry date cannot be before the received date", 400)
    raw_unit_price = data.get("unitPrice")
    if raw_unit_price is None or raw_unit_price == "":
        unit_price = None
    else:
        try:
            unit_price = Decimal(str(raw_unit_price))
        except (InvalidOperation, TypeError, ValueError):
            return _json_error("Unit cost must be a valid amount", 400)
        if not unit_price.is_finite() or not Decimal("0") <= unit_price <= Decimal("1000000"):
            return _json_error("Unit cost must be between 0 and 1,000,000", 400)

    identity = _current_identity()
    try:
        branch_id = _branch_id_for_identity(identity)
    except ValueError as error:
        return _json_error(str(error), 403)
    if branch_id is None:
        return _json_error("Select a branch before receiving inventory", 400)

    async def receive(client: Prisma):
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            branch = await transaction.branch.find_unique(where={"id": branch_id})
            if branch is None or not branch.isActive:
                raise ValueError("Selected branch is unavailable")
            if new_product_data is not None:
                if await transaction.product.find_unique(
                    where={"sku": new_product_data["sku"]}
                ):
                    raise ValueError("That product SKU is already in use")
                product = await transaction.product.create(data=_prepare_model_data(
                    "product",
                    new_product_data,
                    creating=True,
                ))
            else:
                product = await transaction.product.find_unique(where={"id": product_id})
                if product is None or not product.isActive:
                    raise ValueError("Select an active product")

            branch_inventory = await transaction.branchinventory.find_first(
                where={"branchId": branch_id, "productId": product.id}
            )
            if branch_inventory is None:
                await transaction.branchinventory.create(data=_prepare_model_data(
                    "branchinventory",
                    {
                        "branchId": branch_id,
                        "productId": product.id,
                        "quantity": quantity,
                        "price": product.basePrice,
                        "lowStockThreshold": min_stock,
                    },
                    creating=True,
                ))
            else:
                inv_update: dict[str, Any] = {"quantity": {"increment": quantity}}
                if min_stock_provided:
                    inv_update["lowStockThreshold"] = min_stock
                await transaction.branchinventory.update(
                    where={"id": branch_inventory.id},
                    data=inv_update,
                )
            effective_unit_price = (
                unit_price
                if unit_price is not None
                else Decimal(str(product.cost if product.cost is not None else product.basePrice or 0))
            )
            lot = await transaction.inventorylot.create(data=_prepare_model_data(
                "inventorylot",
                {
                    "branchId": branch_id,
                    "productId": product.id,
                    "itemName": product.name,
                    "category": product.category or (new_product_data or {}).get("category") or "Uncategorized",
                    "batchCode": batch_code.strip(),
                    "quantity": quantity,
                    "minStock": min_stock,
                    "unit": unit.strip(),
                    "receivedAt": received_at,
                    "expiresAt": expires_at or None,
                    "unitPrice": effective_unit_price.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
                },
                creating=True,
            ))
            await _write_audit_log(
                transaction,
                identity,
                "inventory_delivery_received",
                "Product",
                product.id,
                branch_id,
                {"sku": product.sku, "lotId": lot.id, "quantity": quantity},
            )
            return lot, product

    try:
        lot, product = _db(receive)
    except ValueError as error:
        return _json_error(str(error), 400)
    except Exception:
        logger.exception("Could not receive product inventory at branch %s", branch_id)
        return _json_error("Could not save product delivery", 500)
    return jsonify({"item": _serialize(lot), "product": _serialize(product)}), 201


@api.get("/admin/branch-inventory/products")
def receivable_branch_products():
    permission_error = _authorize_resource(RESOURCES["inventory-lots"])
    if permission_error:
        return permission_error
    identity = _current_identity()
    try:
        branch_id = _branch_id_for_identity(identity)
    except ValueError as error:
        return _json_error(str(error), 403)
    if branch_id is None:
        return _json_error("Select a branch before viewing receivable products", 400)

    async def load_products(client: Prisma):
        products = await client.product.find_many(
            where={
                "isActive": True,
                "showPOS": True,
                "allowCustomization": False,
            },
            order={"name": "asc"},
            include={
                "branchInventories": True,
            },
        )
        product_images = await _load_product_images(
            client,
            [product.id for product in products],
        )
        images_by_product_id: dict[int, list[dict[str, Any]]] = {}
        for image in product_images:
            images_by_product_id.setdefault(image["productId"], []).append(image)

        result = []
        for product in products:
            all_invs = product.branchInventories or []
            branch_invs = [
                {
                    "id": inv.id,
                    "branchId": inv.branchId,
                    "productId": inv.productId,
                    "quantity": int(inv.quantity or 0),
                    "price": str(inv.price if inv.price is not None else product.basePrice),
                    "lowStockThreshold": int(inv.lowStockThreshold if inv.lowStockThreshold is not None else 5),
                }
                for inv in all_invs
                if inv.branchId == branch_id
            ]
            if not branch_invs:
                branch_invs = [{
                    "branchId": branch_id,
                    "productId": product.id,
                    "quantity": 0,
                    "price": str(product.basePrice),
                    "lowStockThreshold": 5,
                }]
            p_imgs = images_by_product_id.get(product.id, [])
            img_urls = [f"/product-images/{img['id']}/image" for img in p_imgs]
            if product.imageUrl and product.imageUrl not in img_urls:
                img_urls.insert(0, product.imageUrl)
            result.append({
                "id": product.id,
                "sku": product.sku,
                "name": product.name,
                "category": product.category,
                "subCategory": product.subCategory,
                "basePrice": str(product.basePrice),
                "unitCost": str(product.cost or product.basePrice),
                "isActive": bool(product.isActive),
                "showPOS": bool(product.showPOS),
                "showOnline": bool(product.showOnline),
                "allowCustomization": bool(product.allowCustomization),
                "imageUrl": product.imageUrl or (img_urls[0] if img_urls else None),
                "imageUrls": img_urls,
                "branchInventories": branch_invs,
                "quantity": branch_invs[0]["quantity"],
                "imageCount": len(p_imgs) + int(
                    bool(product.imageUrl)
                    and not any(
                        str(product.imageUrl).endswith(f"/product-images/{image['id']}/image")
                        for image in p_imgs
                    )
                ),
                "canUploadImages": all(item.branchId == branch_id for item in all_invs),
            })
        return result

    try:
        items = _db(load_products)
        return jsonify({"items": items, "products": items})
    except Exception:
        logger.exception("Could not load products available for branch receiving")
        return _json_error("Could not load receivable products", 500)


@api.get("/admin/custom-cake-reference-images/<int:image_id>/image")
def admin_custom_cake_reference_image(image_id: int):
    resource = RESOURCES["custom-cake-reference-images"]
    permission_error = _authorize_resource(resource)
    if permission_error:
        return permission_error
    identity = _current_identity()
    try:
        branch_id = _branch_id_for_identity(identity)
    except ValueError as error:
        return _json_error(str(error), 403)
    where: dict[str, Any] = {"id": image_id}
    if branch_id is not None:
        where["request"] = {"is": {"branchId": branch_id}}

    async def find_image(client: Prisma):
        return await client.customcakereferenceimage.find_first(where=where)

    try:
        image = _db(find_image)
    except Exception:
        logger.exception("Could not load custom cake reference image %s", image_id)
        return _json_error("Could not load reference image", 500)
    if image is None or not image.imageData or not image.contentType:
        return _json_error("Reference image not found", 404)
    try:
        image_bytes = base64.b64decode(image.imageData, validate=True)
    except (binascii.Error, ValueError):
        logger.error("Stored custom cake reference image %s is invalid", image_id)
        return _json_error("Reference image is unavailable", 500)
    response = Response(image_bytes, mimetype=image.contentType)
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@api.get("/customer/custom-cake-reference-images/<int:image_id>/image")
@_authenticated({"customer"})
def customer_custom_cake_reference_image(image_id: int):
    identity = _current_identity()

    async def find_image(client: Prisma):
        return await client.customcakereferenceimage.find_first(
            where={
                "id": image_id,
                "request": {
                    "is": {
                        "OR": [
                            {"contactEmail": identity["email"]},
                            {"orderItems": {"some": {"order": {"is": {"customerId": identity["id"]}}}}},
                        ]
                    }
                },
            }
        )

    try:
        image = _db(find_image)
    except Exception:
        logger.exception("Could not load customer reference image %s", image_id)
        return _json_error("Could not load reference image", 500)
    if image is None or not image.imageData or not image.contentType:
        return _json_error("Reference image not found", 404)
    try:
        image_bytes = base64.b64decode(image.imageData, validate=True)
    except (binascii.Error, ValueError):
        logger.error("Stored custom cake reference image %s is invalid", image_id)
        return _json_error("Reference image is unavailable", 500)
    response = Response(image_bytes, mimetype=image.contentType)
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@api.post("/admin/support-tickets/<string:ticket_id>/attachments")
def upload_support_ticket_attachment(ticket_id: str):
    resource = RESOURCES["support-attachments"]
    permission_error = _authorize_resource(resource, write=True)
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    if request.content_length is not None and request.content_length > 5 * 1024 * 1024 + 128 * 1024:
        return _json_error("Support attachments must be no larger than 5 MB", 413)

    upload = request.files.get("file")
    if upload is None:
        return _json_error("Choose a file to upload", 400)
    content_type = (upload.mimetype or "").lower()
    allowed_types = {
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/gif",
        "image/webp",
    }
    if content_type not in allowed_types:
        return _json_error("Upload a PDF, JPEG, PNG, GIF, or WebP file", 400)
    file_bytes = upload.stream.read(5 * 1024 * 1024 + 1)
    if not file_bytes or len(file_bytes) > 5 * 1024 * 1024:
        return _json_error("Support attachments must be no larger than 5 MB", 400)
    signature_matches = {
        "application/pdf": file_bytes.startswith(b"%PDF-"),
        "image/jpeg": file_bytes.startswith(b"\xff\xd8\xff"),
        "image/png": file_bytes.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/gif": file_bytes.startswith((b"GIF87a", b"GIF89a")),
        "image/webp": file_bytes.startswith(b"RIFF") and file_bytes[8:12] == b"WEBP",
    }
    if not signature_matches[content_type]:
        return _json_error("The uploaded file does not match its file type", 400)

    file_name = os.path.basename((upload.filename or "").replace("\\", "/"))
    file_name = re.sub(r"[^A-Za-z0-9._ -]", "_", file_name).strip()[:180]
    if not file_name:
        return _json_error("The uploaded file must have a valid file name", 400)
    storage_key = f"support-ticket/{ticket_id}/{secrets.token_urlsafe(24)}"

    async def create_attachment(client: Prisma):
        identity = _current_identity()
        branch_id = _branch_id_for_identity(identity) if identity else None
        ticket_where: dict[str, Any] = {"id": ticket_id}
        if identity and identity.get("role") == "admin":
            ticket_where["branchId"] = branch_id
        ticket = await client.supportticket.find_first(where=ticket_where)
        if ticket is None:
            return None
        return await client.supportticketattachment.create(data={
            "ticketId": ticket_id,
            "fileName": file_name,
            "storageKey": storage_key,
            "contentType": content_type,
            "fileData": base64.b64encode(file_bytes).decode("ascii"),
        })

    try:
        attachment = _db(create_attachment)
    except Exception:
        logger.exception("Could not save an attachment for support ticket %s", ticket_id)
        return _json_error("Could not save the support attachment", 500)
    if attachment is None:
        return _json_error("Support ticket not found", 404)
    item = _serialize(attachment)
    item["fileUrl"] = f"/api/v1/admin/support-attachments/{item['id']}/file"
    item.pop("fileData", None)
    return jsonify({"item": item}), 201


@api.get("/admin/support-attachments/<int:attachment_id>/file")
def admin_support_ticket_attachment_file(attachment_id: int):
    resource = RESOURCES["support-attachments"]
    permission_error = _authorize_resource(resource)
    if permission_error:
        return permission_error

    async def find_attachment(client: Prisma):
        return await client.supportticketattachment.find_unique(
            where={"id": attachment_id},
            include={"ticket": True},
        )

    try:
        attachment = _db(find_attachment)
    except Exception:
        logger.exception("Could not load support attachment %s", attachment_id)
        return _json_error("Could not load the support attachment", 500)
    identity = _current_identity()
    if (
        attachment is None
        or (
            identity
            and identity.get("role") == "admin"
            and (
                attachment.ticket is None
                or attachment.ticket.branchId != _branch_id_for_identity(identity)
            )
        )
        or not attachment.fileData
    ):
        return _json_error("Support attachment not found", 404)
    try:
        file_bytes = base64.b64decode(attachment.fileData, validate=True)
    except (binascii.Error, ValueError):
        logger.error("Stored support attachment %s has invalid file data", attachment_id)
        return _json_error("Support attachment is unavailable", 500)

    allowed_types = {
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/gif",
        "image/webp",
    }
    content_type = attachment.contentType
    if content_type not in allowed_types:
        content_type = "application/octet-stream"
    file_name = re.sub(
        r"[^A-Za-z0-9._ -]",
        "_",
        os.path.basename(attachment.fileName.replace("\\", "/")),
    ).strip()[:180] or "support-attachment"
    response = Response(file_bytes, mimetype=content_type)
    response.headers["Content-Disposition"] = f'attachment; filename="{file_name}"'
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@api.get("/auth/csrf")
def csrf_token():
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return jsonify({"csrfToken": session["csrf_token"]})


@api.post("/auth/register")
def register_customer():
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    name = data.get("name")
    email = data.get("email")
    password = data.get("password")
    if not all(isinstance(value, str) and value.strip() for value in (name, email, password)):
        return _json_error("name, email, and password are required", 400)
    if len(password) < 12:
        return _json_error("Password must contain at least 12 characters", 400)

    async def create_customer(client: Prisma):
        return await client.customer.create(data={
            "name": name.strip(),
            "email": email.strip().lower(),
            "phone": data.get("phone"),
            "passwordHash": generate_password_hash(password),
        })

    try:
        customer = _db(create_customer)
    except Exception:
        logger.exception("Customer registration failed")
        return _json_error("Could not register customer; the email may already be in use", 409)

    identity = {
        "id": customer.id,
        "role": "customer",
        "name": customer.name,
        "email": customer.email,
    }
    try:
        mfa_roles = _get_system_settings_row().get("mfaRoles") or []
    except Exception:
        logger.exception("Could not read system MFA policy during customer registration")
        return _json_error("Authentication policy service is temporarily unavailable. Please try again.", 503)

    if "customer" in mfa_roles:
        code = f"{secrets.randbelow(1000000):06d}"
        session["pending_mfa"] = {
            "identity": identity,
            "codeHash": generate_password_hash(code),
            "expiresAt": (datetime.now().astimezone() + timedelta(minutes=10)).isoformat(),
            "trustDevice": False,
            "markEmailVerified": True,
        }
        try:
            send_email_message(
                recipient=customer.email,
                subject="Angeliz Cakes — Verify Your New Account",
                body=(
                    f"Welcome to Angeliz Cakes, {customer.name}!\n\n"
                    f"Your 6-digit verification code is: {code}\n\n"
                    "This code expires in 10 minutes. Enter it to complete your sign up."
                ),
            )
        except Exception:
            logger.exception("Could not send registration verification email")
            return _json_error("Account created, but we could not send the verification code email. Please sign in to retry.", 503)
        return jsonify({
            "mfaRequired": True,
            "role": "customer",
            "email": customer.email,
            "message": "Account created! Enter the 6-digit verification code sent to your email.",
        }), 202

    return _login_result(identity), 201


@api.post("/auth/email-verification/send")
@_authenticated({"customer"})
def send_customer_email_verification():
    identity = _current_identity()

    async def find_customer(client: Prisma):
        return await client.customer.find_unique(where={"id": identity["id"]})

    try:
        customer = _db(find_customer)
    except Exception:
        logger.exception("Could not load customer for email verification")
        return _json_error("Could not start email verification", 503)
    if customer is None:
        return _json_error("Customer account not found", 404)
    if customer.emailVerified:
        return jsonify({"emailVerified": True})

    now = datetime.now(timezone.utc)
    if customer.emailVerificationSentAt:
        sent_at = customer.emailVerificationSentAt
        if sent_at.tzinfo is None:
            sent_at = sent_at.replace(tzinfo=timezone.utc)
        wait_seconds = 60 - int((now - sent_at).total_seconds())
        if wait_seconds > 0:
            return _json_error(
                f"Please wait {wait_seconds} seconds before requesting another code",
                429,
            )

    code = f"{secrets.randbelow(1_000_000):06d}"
    secret_key = current_app.secret_key
    if not secret_key:
        logger.error("Email verification requires a configured session key")
        return _json_error("Email verification is not configured", 503)
    if isinstance(secret_key, str):
        secret_key = secret_key.encode("utf-8")
    code_hash = hmac.new(
        secret_key,
        f"{customer.id}:{code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    async def save_code(client: Prisma):
        return await client.customer.update(
            where={"id": customer.id},
            data={
                "emailVerificationCodeHash": code_hash,
                "emailVerificationExpiresAt": now + timedelta(minutes=10),
                "emailVerificationSentAt": now,
                "emailVerificationAttempts": 0,
            },
        )

    try:
        _db(save_code)
    except Exception:
        logger.exception("Could not save customer email verification code")
        return _json_error("Could not start email verification", 503)

    try:
        send_verification_code(customer.email, code)
    except (EmailConfigurationError, OSError, TimeoutError):
        logger.exception("Could not send customer email verification code")

        async def clear_code(client: Prisma):
            return await client.customer.update(
                where={"id": customer.id},
                data={
                    "emailVerificationCodeHash": None,
                    "emailVerificationExpiresAt": None,
                    "emailVerificationAttempts": 0,
                },
            )

        try:
            _db(clear_code)
        except Exception:
            logger.exception("Could not clear unsent email verification code")
        return _json_error("Could not send a verification email", 503)

    return jsonify({"message": "A verification code was sent to your email"})


@api.post("/auth/email-verification/verify")
@_authenticated({"customer"})
def verify_customer_email():
    data = request.get_json(silent=True)
    code = data.get("code") if isinstance(data, dict) else None
    if not isinstance(code, str) or len(code) != 6 or not code.isdigit():
        return _json_error("Enter the six-digit verification code", 400)

    identity = _current_identity()

    async def find_customer(client: Prisma):
        return await client.customer.find_unique(where={"id": identity["id"]})

    try:
        customer = _db(find_customer)
    except Exception:
        logger.exception("Could not load customer for email verification")
        return _json_error("Could not verify email", 503)
    if customer is None:
        return _json_error("Customer account not found", 404)
    if customer.emailVerified:
        return jsonify({"emailVerified": True})
    if not customer.emailVerificationCodeHash or not customer.emailVerificationExpiresAt:
        return _json_error("Request a new verification code first", 400)

    now = datetime.now(timezone.utc)
    expires_at = customer.emailVerificationExpiresAt
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        async def clear_expired_code(client: Prisma):
            return await client.customer.update(
                where={"id": customer.id},
                data={
                    "emailVerificationCodeHash": None,
                    "emailVerificationExpiresAt": None,
                    "emailVerificationAttempts": 0,
                },
            )

        try:
            _db(clear_expired_code)
        except Exception:
            logger.exception("Could not clear expired email verification code")
            return _json_error("Could not verify email", 503)
        return _json_error("The verification code expired; request a new one", 400)

    attempts = customer.emailVerificationAttempts or 0
    if attempts >= 5:
        return _json_error("Too many incorrect codes; request a new one", 429)

    secret_key = current_app.secret_key
    if isinstance(secret_key, str):
        secret_key = secret_key.encode("utf-8")
    expected_hash = hmac.new(
        secret_key,
        f"{customer.id}:{code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(customer.emailVerificationCodeHash, expected_hash):
        new_attempts = attempts + 1

        async def record_failed_attempt(client: Prisma):
            return await client.customer.update(
                where={"id": customer.id},
                data={
                    "emailVerificationAttempts": new_attempts,
                    **(
                        {
                            "emailVerificationCodeHash": None,
                            "emailVerificationExpiresAt": None,
                            "emailVerificationSentAt": None,
                            "emailVerificationAttempts": 0,
                        }
                        if new_attempts >= 5
                        else {}
                    ),
                },
            )

        try:
            _db(record_failed_attempt)
        except Exception:
            logger.exception("Could not record email verification attempt")
            return _json_error("Could not verify email", 503)
        if new_attempts >= 5:
            return _json_error("Too many incorrect codes; request a new one", 429)
        return _json_error("The verification code is incorrect", 400)

    async def mark_verified(client: Prisma):
        return await client.customer.update(
            where={"id": customer.id},
            data={
                "emailVerified": True,
                "emailVerificationCodeHash": None,
                "emailVerificationExpiresAt": None,
                "emailVerificationSentAt": None,
                "emailVerificationAttempts": 0,
            },
        )

    try:
        _db(mark_verified)
    except Exception:
        logger.exception("Could not mark customer email as verified")
        return _json_error("Could not verify email", 503)
    return jsonify({"emailVerified": True})


@api.post("/auth/password-reset/send")
def send_password_reset():
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    data = request.get_json(silent=True)
    email = data.get("email") if isinstance(data, dict) else None
    if not isinstance(email, str):
        return _json_error("Enter a valid email address", 400)
    email = email.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        return _json_error("Enter a valid email address", 400)

    generic_response = jsonify({
        "message": "If an account exists for that email, a reset code will be sent."
    })

    async def find_customer(client: Prisma):
        return await client.customer.find_unique(where={"email": email})

    try:
        customer = _db(find_customer)
    except Exception:
        logger.exception("Could not look up account for password reset")
        return _json_error("Password reset is temporarily unavailable", 503)
    if customer is None or not customer.passwordHash:
        return generic_response, 202

    now = datetime.now(timezone.utc)
    if customer.passwordResetSentAt:
        sent_at = customer.passwordResetSentAt
        if sent_at.tzinfo is None:
            sent_at = sent_at.replace(tzinfo=timezone.utc)
        if (now - sent_at).total_seconds() < 60:
            return generic_response, 202

    code = f"{secrets.randbelow(1_000_000):06d}"
    try:
        code_hash = _password_reset_code_hash(customer.id, code)
    except RuntimeError:
        logger.exception("Password reset is missing its signing secret")
        return _json_error("Password reset is temporarily unavailable", 503)

    async def save_code(client: Prisma):
        return await client.customer.update(
            where={"id": customer.id},
            data={
                "passwordResetCodeHash": code_hash,
                "passwordResetExpiresAt": now + timedelta(minutes=10),
                "passwordResetSentAt": now,
                "passwordResetAttempts": 0,
            },
        )

    try:
        _db(save_code)
    except Exception:
        logger.exception("Could not save customer password reset code")
        return _json_error("Password reset is temporarily unavailable", 503)

    try:
        send_password_reset_code(customer.email, code)
    except Exception as error:
        logger.exception("Could not send customer password reset email")

        async def clear_unsent_code(client: Prisma):
            return await client.customer.update(
                where={"id": customer.id},
                data={
                    "passwordResetCodeHash": None,
                    "passwordResetExpiresAt": None,
                    "passwordResetSentAt": None,
                    "passwordResetAttempts": 0,
                },
            )

        try:
            _db(clear_unsent_code)
        except Exception:
            logger.exception("Could not clear unsent password reset code")
        debug_email_errors = (
            os.getenv("APP_ENV", "").strip().lower() == "development"
            and os.getenv("EMAIL_DEBUG_ERRORS", "").strip().lower()
            in {"1", "true", "yes"}
        )
        if debug_email_errors:
            diagnostic = getattr(error, "diagnostic", type(error).__name__)
            return _json_error(f"Password reset email failed: {diagnostic}", 503)
    return generic_response, 202


@api.post("/auth/password-reset/confirm")
def confirm_password_reset():
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    email = data.get("email")
    code = data.get("code")
    new_password = data.get("newPassword")
    if not isinstance(email, str):
        return _json_error("Enter a valid email address", 400)
    email = email.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        return _json_error("Enter a valid email address", 400)
    if not isinstance(code, str) or len(code) != 6 or not code.isdigit():
        return _json_error("Enter the six-digit reset code", 400)
    if not isinstance(new_password, str) or len(new_password) < 12:
        return _json_error("Password must contain at least 12 characters", 400)

    async def find_customer(client: Prisma):
        return await client.customer.find_unique(where={"email": email})

    try:
        customer = _db(find_customer)
    except Exception:
        logger.exception("Could not look up account for password reset")
        return _json_error("Password reset is temporarily unavailable", 503)
    if customer is None or not customer.passwordHash:
        return _json_error("The reset code is invalid or expired", 400)
    if not customer.passwordResetCodeHash or not customer.passwordResetExpiresAt:
        return _json_error("Request a new password reset code", 400)

    expires_at = customer.passwordResetExpiresAt
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= datetime.now(timezone.utc):
        async def clear_expired_code(client: Prisma):
            return await client.customer.update(
                where={"id": customer.id},
                data={
                    "passwordResetCodeHash": None,
                    "passwordResetExpiresAt": None,
                    "passwordResetAttempts": 0,
                },
            )

        try:
            _db(clear_expired_code)
        except Exception:
            logger.exception("Could not clear expired password reset code")
            return _json_error("Password reset is temporarily unavailable", 503)
        return _json_error("The reset code expired; request a new one", 400)

    attempts = customer.passwordResetAttempts or 0
    if attempts >= 5:
        return _json_error("Too many incorrect codes; request a new one", 429)

    expected_hash = _password_reset_code_hash(customer.id, code)
    if not hmac.compare_digest(customer.passwordResetCodeHash, expected_hash):
        new_attempts = attempts + 1
        async def record_failed_attempt(client: Prisma):
            return await client.customer.update(
                where={"id": customer.id},
                data={
                    "passwordResetAttempts": (
                        0 if new_attempts >= 5 else new_attempts
                    ),
                    **(
                        {
                            "passwordResetCodeHash": None,
                            "passwordResetExpiresAt": None,
                        }
                        if new_attempts >= 5
                        else {}
                    ),
                },
            )

        try:
            _db(record_failed_attempt)
        except Exception:
            logger.exception("Could not record password reset attempt")
            return _json_error("Password reset is temporarily unavailable", 503)
        if new_attempts >= 5:
            return _json_error("Too many incorrect codes; request a new one", 429)
        return _json_error("The reset code is incorrect", 400)

    async def reset_customer_password(client: Prisma):
        return await client.customer.update(
            where={"id": customer.id},
            data={
                "passwordHash": generate_password_hash(new_password),
                "passwordResetCodeHash": None,
                "passwordResetExpiresAt": None,
                "passwordResetSentAt": None,
                "passwordResetAttempts": 0,
            },
        )

    try:
        _db(reset_customer_password)
    except Exception:
        logger.exception("Could not reset customer password")
        return _json_error("Password reset is temporarily unavailable", 503)
    return jsonify({"message": "Password reset successfully. You can now sign in."})


_AUTH_RATE_WINDOW_SECONDS = 15 * 60
_AUTH_MAX_FAILURES = 5
_auth_failure_buckets: dict[str, list[float]] = {}


def _auth_rate_key(identifier: str) -> str:
    remote_ip = (request.remote_addr or "unknown").strip()
    return f"{remote_ip}:{identifier.strip().lower()}"


def _prune_auth_buckets(cutoff: float) -> None:
    if len(_auth_failure_buckets) <= 1024:
        return
    expired = [k for k, timestamps in _auth_failure_buckets.items() if not any(ts > cutoff for ts in timestamps)]
    for k in expired:
        _auth_failure_buckets.pop(k, None)


def _check_auth_rate_limit(identifier: str):
    key = _auth_rate_key(identifier)
    now = datetime.now().timestamp()
    cutoff = now - _AUTH_RATE_WINDOW_SECONDS
    _prune_auth_buckets(cutoff)
    recent = [ts for ts in _auth_failure_buckets.get(key, []) if ts > cutoff]
    if recent:
        _auth_failure_buckets[key] = recent
    else:
        _auth_failure_buckets.pop(key, None)
    if len(recent) >= _AUTH_MAX_FAILURES:
        retry_after = max(1, int(_AUTH_RATE_WINDOW_SECONDS - (now - recent[0])))
        response = _json_error("Too many failed attempts. Please try again later.", 429)
        response.headers["Retry-After"] = str(retry_after)
        return response
    return None


def _record_auth_failure(identifier: str) -> None:
    key = _auth_rate_key(identifier)
    now = datetime.now().timestamp()
    cutoff = now - _AUTH_RATE_WINDOW_SECONDS
    recent = [ts for ts in _auth_failure_buckets.get(key, []) if ts > cutoff]
    recent.append(now)
    _auth_failure_buckets[key] = recent


def _clear_auth_failures(identifier: str) -> None:
    _auth_failure_buckets.pop(_auth_rate_key(identifier), None)


@api.post("/auth/login")
def login():
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    email = data.get("email", data.get("username"))
    password = data.get("password")
    requested_role = data.get("role")
    if not isinstance(email, str) or not isinstance(password, str):
        return _json_error("email and password are required", 400)
    rate_error = _check_auth_rate_limit(email)
    if rate_error:
        return rate_error
    if requested_role is not None and (
        not isinstance(requested_role, str)
        or requested_role not in {"customer", "admin", "super_admin"}
    ):
        return _json_error("Unsupported account role", 400)

    async def find_account(client: Prisma):
        normalized_email = email.strip().lower()
        roles = (
            [requested_role]
            if requested_role is not None
            else ["customer", "admin", "super_admin"]
        )
        finders = {
            "customer": client.customer.find_unique,
            "admin": client.admin.find_unique,
            "super_admin": client.superadmin.find_unique,
        }
        accounts = await asyncio.gather(*(
            finders[account_role](where={"email": normalized_email})
            for account_role in roles
        ))
        matching_accounts = []
        for account_role, account in zip(roles, accounts):
            if account is None:
                continue
            if account_role == "admin" and not account.isActive:
                continue
            if account_role == "customer" and (not account.isActive or account.isBlocked):
                continue
            password_field = "passwordHash" if account_role == "customer" else "password"
            password_hash = getattr(account, password_field, None)
            try:
                valid_password = bool(password_hash) and check_password_hash(
                    password_hash,
                    password,
                )
            except (ValueError, TypeError):
                valid_password = False
            if valid_password:
                matching_accounts.append((account_role, account))

        if len(matching_accounts) != 1:
            return None, None

        account_role, account = matching_accounts[0]
        if account_role == "admin":
            account = await client.admin.update(
                where={"id": account.id},
                data={"lastLogin": datetime.now().astimezone()},
            )
        return account_role, account

    try:
        role, account = _db(find_account)
    except Exception:
        logger.exception("Authentication lookup failed")
        return _json_error("Authentication service unavailable", 503)

    if account is None:
        _record_auth_failure(email)
        try:
            async def log_failed_login(client: Prisma):
                await _write_audit_log(
                    client,
                    {"role": requested_role or "unknown", "email": email.strip().lower()},
                    "login_failed",
                    "Session",
                    "0",
                    None,
                    {
                        "accountName": email.strip().lower(),
                        "email": email.strip().lower(),
                        "result": "Failed",
                        "device": (request.user_agent.string or "Unknown device")[:200],
                    },
                )
            _db(log_failed_login)
        except Exception:
            logger.exception("Could not record failed login audit")
        return _json_error("Invalid email or password", 401)
    _clear_auth_failures(email)

    identity = {"id": account.id, "role": role, "email": account.email}
    if role == "customer":
        identity["name"] = account.name
    elif role == "admin":
        identity["branchId"] = account.assignedBranchId
        identity["permissions"] = account.permissions
        identity["mustChangePassword"] = account.mustChangePassword
    else:
        identity["permissions"] = account.permissions
        identity["mustChangePassword"] = account.mustChangePassword

    login_loc = _extract_login_location(data)
    if role == "admin":
        try:
            fence = _db(lambda c: _get_admin_geofence(c, account.id))
        except Exception:
            logger.exception("Could not check geofence for admin %s", account.id)
            return _json_error("Location verification service is temporarily unavailable. Please try again.", 503)
        if fence and fence.get("enforced"):
            if login_loc["latitude"] is None or login_loc["longitude"] is None:
                return jsonify({
                    "error": "Location access is required to sign in to this Branch Admin account. Please allow browser location and try again.",
                    "locationRequired": True,
                }), 403
            dist_m = _haversine_meters(
                login_loc["latitude"],
                login_loc["longitude"],
                fence["latitude"],
                fence["longitude"],
            )
            login_loc["distanceMeters"] = int(round(dist_m))
            if fence.get("label"):
                login_loc["location"] = f"{login_loc['latitude']:.5f}, {login_loc['longitude']:.5f} ({int(round(dist_m))}m from {fence['label']})"
            if dist_m > fence["radiusMeters"]:
                try:
                    async def log_geofence_block(client: Prisma):
                        await _write_audit_log(
                            client,
                            identity,
                            "login_failed",
                            "Session",
                            str(account.id),
                            identity.get("branchId"),
                            {
                                "accountName": account.email,
                                "email": account.email,
                                "role": role,
                                "result": f"Blocked (Outside Geofence · {int(round(dist_m))}m)",
                                "device": (request.user_agent.string or "Unknown device")[:200],
                                "location": login_loc["location"],
                                "latitude": login_loc["latitude"],
                                "longitude": login_loc["longitude"],
                                "ipAddress": login_loc["ipAddress"],
                            },
                        )
                    _db(log_geofence_block)
                except Exception:
                    logger.exception("Could not record geofence block audit")
                return _json_error(
                    f"Sign-in blocked: you are ~{int(round(dist_m))}m away from the allowed branch location (limit: {fence['radiusMeters']}m).",
                    403,
                )

    # Check SystemSetting MFA requirements & SuperAdmin trusted device cookie (fail closed on DB error)
    try:
        mfa_roles = _get_system_settings_row().get("mfaRoles") or []
    except Exception:
        logger.exception("Could not read system MFA policy during login")
        return _json_error("Authentication policy service is temporarily unavailable. Please try again.", 503)
    if role in mfa_roles:
        trusted_cookie = request.cookies.get("angeliz_trusted_device", "").strip()
        is_trusted_device = False
        if role == "super_admin" and trusted_cookie:
            token_hash = hashlib.sha256(trusted_cookie.encode("utf-8")).hexdigest()
            try:
                async def check_trusted(client: Prisma):
                    rows = await client.query_raw(
                        'SELECT "id" FROM "TrustedDevice" WHERE "superAdminId" = $1 AND "deviceTokenHash" = $2 LIMIT 1',
                        account.id,
                        token_hash,
                    )
                    if rows:
                        await client.execute_raw(
                            'UPDATE "TrustedDevice" SET "lastUsedAt" = NOW(), "ipAddress" = $1 WHERE "id" = $2',
                            request.remote_addr or "",
                            rows[0]["id"],
                        )
                        return True
                    return False
                is_trusted_device = bool(_db(check_trusted))
            except Exception:
                is_trusted_device = False

        if not is_trusted_device:
            code = f"{secrets.randbelow(1000000):06d}"
            session["pending_mfa"] = {
                "identity": identity,
                "codeHash": generate_password_hash(code),
                "expiresAt": (datetime.now().astimezone() + timedelta(minutes=10)).isoformat(),
                "trustDevice": role == "super_admin",
                "loginLocation": login_loc,
            }
            try:
                send_email_message(
                    recipient=account.email,
                    subject="Angeliz Cakes — Login Verification Code",
                    body=(
                        f"Your one-time login verification code is: {code}\n\n"
                        "This code expires in 10 minutes. "
                        + ("Once verified, this device will be remembered as a trusted device." if role == "super_admin" else "")
                    ),
                )
            except Exception:
                logger.exception("Could not send MFA verification email")
                return _json_error("Could not send verification code email. Please try again.", 503)
            return jsonify({
                "mfaRequired": True,
                "role": role,
                "email": account.email,
                "message": "A 6-digit verification code has been sent to your email.",
            }), 202

    try:
        async def log_successful_login(client: Prisma):
            await _write_audit_log(
                client,
                identity,
                "login_success",
                "Session",
                str(account.id),
                identity.get("branchId"),
                {
                    "accountName": identity.get("name") or account.email,
                    "email": account.email,
                    "role": role,
                    "result": "Successful",
                    "device": (request.user_agent.string or "Unknown device")[:200],
                    "location": login_loc["location"],
                    "latitude": login_loc["latitude"],
                    "longitude": login_loc["longitude"],
                    "ipAddress": login_loc["ipAddress"],
                },
            )
        _db(log_successful_login)
    except Exception:
        logger.exception("Could not record successful login audit")

    return _login_result(identity)


@api.post("/auth/logout")
@_authenticated()
def logout():
    identity = _current_identity()
    if identity:
        try:
            async def log_logout(client: Prisma):
                await _write_audit_log(
                    client,
                    identity,
                    "logout",
                    "Session",
                    str(identity.get("id", "0")),
                    identity.get("branchId"),
                    {
                        "accountName": identity.get("name") or identity.get("email", "Unknown"),
                        "email": identity.get("email", "unknown"),
                        "result": "Logged Out",
                        "device": (request.user_agent.string or "Unknown device")[:200],
                    },
                )
            _db(log_logout)
        except Exception:
            logger.exception("Could not record logout audit")
    session.clear()
    return jsonify({"status": "signed_out"})


@api.get("/auth/me")
@_authenticated()
def current_user():
    return jsonify({"user": _current_identity()})


@api.get("/admin/profile")
def admin_profile():
    identity = _current_identity()
    if identity is None or identity.get("role") not in {"admin", "super_admin"}:
        return _json_error("Administrator authentication required", 401)
    try:
        if not _refresh_admin_identity(identity):
            return _json_error("Administrator account is unavailable", 401)
    except Exception:
        logger.exception("Could not verify administrator profile access")
        return _json_error("Could not verify administrator access", 503)
    if identity.get("mustChangePassword"):
        return _json_error("Change the temporary password before continuing", 403)

    async def load_profile(client: Prisma):
        if identity["role"] == "admin":
            account = await client.admin.find_unique(where={"id": identity["id"]})
            if account is None:
                return None
            branch_id = account.assignedBranchId
            branch = await client.branch.find_unique(where={"id": branch_id})
            staff = await client.staffmember.find_first(
                where={"email": account.email, "branchId": branch_id}
            )
            return {
                "id": account.id,
                "email": account.email,
                "role": account.role,
                "permissions": account.permissions,
                "branchId": branch_id,
                "branchName": branch.name if branch else None,
                "accountStatus": "Active" if account.isActive else "Disabled",
                "lastLogin": account.lastLogin,
                "staffId": staff.id if staff else None,
                "name": staff.name if staff else None,
                "phone": staff.phone if staff else None,
                "staffRole": staff.role if staff else None,
            }

        account = await client.superadmin.find_unique(where={"id": identity["id"]})
        if account is None:
            return None
        branch_id = session.get("selected_branch_id")
        branch = (
            await client.branch.find_unique(where={"id": branch_id})
            if isinstance(branch_id, int)
            else None
        )
        return {
            "id": account.id,
            "email": account.email,
            "role": account.role,
            "permissions": account.permissions,
            "branchId": branch_id,
            "branchName": branch.name if branch else "All branches",
            "accountStatus": "Active",
            "lastLogin": None,
            "staffId": None,
            "name": None,
            "phone": None,
            "staffRole": None,
        }

    try:
        profile = _db(load_profile)
    except Exception:
        logger.exception("Could not load administrator profile")
        return _json_error("Could not load administrator profile", 500)
    if profile is None:
        return _json_error("Administrator account is unavailable", 404)
    return jsonify({"profile": _serialize(profile)})


@api.post("/auth/change-password")
@_authenticated({"admin", "super_admin", "customer"})
def change_password():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    current_password = data.get("currentPassword")
    new_password = data.get("newPassword")
    if not isinstance(current_password, str) or not isinstance(new_password, str):
        return _json_error("Current and new passwords are required", 400)
    if len(new_password) < 14:
        return _json_error("New password must contain at least 14 characters", 400)
    identity = _current_identity()
    model_name = {
        "customer": "customer",
        "admin": "admin",
        "super_admin": "superadmin",
    }[identity["role"]]
    password_field = "passwordHash" if identity["role"] == "customer" else "password"

    async def update_password(client: Prisma):
        model = getattr(client, model_name)
        account = await model.find_unique(where={"id": identity["id"]})
        stored_hash = getattr(account, password_field, None) if account is not None else None
        if account is None or not stored_hash or not check_password_hash(
            stored_hash,
            current_password,
        ):
            raise ValueError("Current password is incorrect")
        await model.update(
            where={"id": identity["id"]},
            data={
                password_field: generate_password_hash(new_password),
                **(
                    {"mustChangePassword": False}
                    if identity["role"] in {"admin", "super_admin"}
                    else {}
                ),
            },
        )
        return account

    try:
        _db(update_password)
    except ValueError as error:
        return _json_error(str(error), 400)
    except Exception:
        logger.exception("Could not update account password")
        return _json_error("Could not update password", 500)
    identity["mustChangePassword"] = False
    session["identity"] = identity
    return jsonify({"status": "password_updated"})


@api.route("/admin/branch-context", methods=["GET", "POST"])
def admin_branch_context():
    identity = _current_identity()
    if identity is None or identity.get("role") not in {"admin", "super_admin"}:
        return _json_error("Administrator authentication required", 401)
    try:
        if not _refresh_admin_identity(identity):
            return _json_error("Administrator account is unavailable", 401)
    except Exception:
        logger.exception("Could not verify administrator branch access")
        return _json_error("Could not verify administrator access", 503)
    if identity.get("mustChangePassword"):
        return _json_error("Change the temporary password before continuing", 403)
    if request.method == "POST":
        csrf_error = _require_csrf()
        if csrf_error:
            return csrf_error
    if identity["role"] == "admin":
        if request.method == "POST":
            return _json_error("Branch administrators cannot change their assigned branch", 403)
        branch_id = identity.get("branchId")
        if not isinstance(branch_id, int):
            return _json_error("This admin account has no assigned branch", 403)
        async def load_assigned_branch(client: Prisma):
            branch = await client.branch.find_unique(where={"id": branch_id})
            return [branch] if branch and branch.isActive else []

        try:
            branches = _db(load_assigned_branch)
        except Exception:
            logger.exception("Could not load assigned admin branch")
            return _json_error("Could not load branch access", 500)
        if not branches:
            return _json_error("Assigned branch is unavailable", 403)
        return jsonify({
            "branches": _serialize(branches),
            "activeBranchId": branch_id,
            "canSelectBranch": False,
        })

    if request.method == "POST":
        data = request.get_json(silent=True)
        if not isinstance(data, dict) or set(data) != {"branchId"}:
            return _json_error("branchId is required (null selects all branches)", 400)
        branch_id = data["branchId"]
        if branch_id is not None and (
            not isinstance(branch_id, int) or isinstance(branch_id, bool)
        ):
            return _json_error("branchId must be an integer or null", 400)

        async def select_branch(client: Prisma):
            if branch_id is not None:
                branch = await client.branch.find_unique(where={"id": branch_id})
                if branch is None or not branch.isActive:
                    raise ValueError("Selected branch is unavailable")
            await _write_audit_log(
                client,
                identity,
                "branch_context_changed",
                "Branch",
                branch_id or 0,
                branch_id,
                {"selectedBranchId": branch_id},
            )

        try:
            _db(select_branch)
        except ValueError as error:
            return _json_error(str(error), 400)
        except Exception:
            logger.exception("Could not update selected branch")
            return _json_error("Could not update branch context", 500)
        if branch_id is None:
            session.pop("selected_branch_id", None)
        else:
            session["selected_branch_id"] = branch_id

    async def load_branches(client: Prisma):
        return await client.branch.find_many(where={"isActive": True})

    try:
        branches = _db(load_branches)
    except Exception:
        logger.exception("Could not load branch choices")
        return _json_error("Could not load branches", 500)
    return jsonify({
        "branches": _serialize(branches),
        "activeBranchId": session.get("selected_branch_id"),
        "canSelectBranch": True,
    })


ADMIN_PERMISSIONS = {
    "manage_orders",
    "manage_inventory",
    "manage_customers",
    "view_customers",
    "manage_users",
    "view_reports",
    "manage_promotions",
    "view_audit_logs",
}


class AdminAccountConflict(Exception):
    pass


def _admin_account_response(account: Any) -> dict[str, Any]:
    return {
        "id": account.id,
        "username": account.email,
        "assignedBranchId": account.assignedBranchId,
        "permissions": account.permissions,
        "isActive": account.isActive,
        "mustChangePassword": account.mustChangePassword,
        "lastLogin": account.lastLogin,
        "createdAt": account.createdAt,
        "updatedAt": account.updatedAt,
    }


def _admin_user_payload(*, creating: bool) -> tuple[dict[str, Any] | None, Any]:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, _json_error("A JSON object is required", 400)
    allowed = {"username", "assignedBranchId", "permissions", "isActive"}
    if creating:
        allowed.add("password")
    else:
        allowed.add("password")
    if set(data) - allowed:
        return None, _json_error("Unsupported administrator account fields", 400)
    username = data.get("username")
    if creating and (
        not isinstance(username, str)
        or not username.strip()
    ):
        return None, _json_error("An administrator email is required", 400)
    if username is not None and (
        not isinstance(username, str)
        or not username.strip()
        or "@" not in username
        or any(character.isspace() for character in username)
    ):
        return None, _json_error("A valid administrator email is required", 400)
    password = data.get("password")
    if creating and (not isinstance(password, str) or len(password) < 14):
        return None, _json_error("Password must contain at least 14 characters", 400)
    if password is not None and (
        not isinstance(password, str) or len(password) < 14
    ):
        return None, _json_error("Password must contain at least 14 characters", 400)
    branch_id = data.get("assignedBranchId")
    if branch_id is not None and (
        not isinstance(branch_id, int) or isinstance(branch_id, bool)
    ):
        return None, _json_error("assignedBranchId must be an integer", 400)
    if not creating and "assignedBranchId" in data and branch_id is None:
        return None, _json_error("An assigned branch is required", 400)
    if creating and branch_id is None:
        return None, _json_error("An assigned branch is required", 400)
    permissions = data.get("permissions")
    if permissions is not None and (
        not isinstance(permissions, list)
        or any(
            not isinstance(permission, str) or permission not in ADMIN_PERMISSIONS
            for permission in permissions
        )
        or len(permissions) != len(set(permissions))
    ):
        return None, _json_error("One or more administrator permissions are invalid", 400)
    is_active = data.get("isActive")
    if is_active is not None and not isinstance(is_active, bool):
        return None, _json_error("isActive must be a boolean", 400)
    cleaned = dict(data)
    if username is not None:
        cleaned["username"] = username.strip().lower()
    return cleaned, None


def _require_super_admin():
    identity = _current_identity()
    if identity is None:
        return None, _json_error("Administrator authentication required", 401)
    if identity.get("role") != "super_admin":
        return None, _json_error("This operation is restricted to super administrators", 403)
    if identity.get("mustChangePassword"):
        return None, _json_error("Change the temporary password before continuing", 403)
    return identity, None


@api.route("/admin/accounts", methods=["GET", "POST"])
def admin_accounts():
    identity, permission_error = _require_super_admin()
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    if request.method == "GET":
        async def list_accounts(client: Prisma):
            return await client.admin.find_many()

        try:
            accounts = _db(list_accounts)
        except Exception:
            logger.exception("Could not list administrator accounts")
            return _json_error("Could not load administrator accounts", 500)
        return jsonify({"items": _serialize([
            _admin_account_response(account) for account in accounts
        ])})

    data, error = _admin_user_payload(creating=True)
    if error:
        return error

    async def create_account(client: Prisma):
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            existing_account = await transaction.admin.find_unique(
                where={"email": data["username"]}
            )
            if existing_account is not None:
                raise AdminAccountConflict(
                    "An administrator account with this email already exists"
                )
            branch = await transaction.branch.find_unique(
                where={"id": data["assignedBranchId"]}
            )
            if branch is None or not branch.isActive:
                raise ValueError("Selected branch is unavailable")
            account = await transaction.admin.create(data={
                "email": data["username"],
                "password": generate_password_hash(data["password"]),
                "permissions": data.get("permissions", []),
                "assignedBranchId": data["assignedBranchId"],
                "isActive": data.get("isActive", True),
                "mustChangePassword": True,
            })
            await _write_audit_log(
                transaction,
                identity,
                "admin_account_created",
                "Admin",
                account.id,
                account.assignedBranchId,
                {"after": _admin_account_response(account)},
            )
            return account

    try:
        account = _db(create_account)
    except AdminAccountConflict as exception:
        return _json_error(str(exception), 409)
    except ValueError as exception:
        return _json_error(str(exception), 400)
    except Exception:
        logger.exception("Could not create administrator account")
        return _json_error("Could not create administrator account", 500)
    return jsonify({"item": _admin_account_response(account)}), 201


@api.route("/admin/accounts/<int:account_id>", methods=["PATCH", "DELETE"])
def admin_account(account_id: int):
    identity, permission_error = _require_super_admin()
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    data: dict[str, Any] = {}
    if request.method == "PATCH":
        data, error = _admin_user_payload(creating=False)
        if error:
            return error

    async def update_account(client: Prisma):
        async with client.tx() as transaction:
            account = await transaction.admin.find_unique(where={"id": account_id})
            if account is None:
                return None
            before = _admin_account_response(account)
            if request.method == "DELETE":
                await transaction.admin.delete(where={"id": account_id})
                await _write_audit_log(
                    transaction,
                    identity,
                    "admin_account_deleted",
                    "Admin",
                    account.id,
                    account.assignedBranchId,
                    {"before": before},
                )
                return {"deleted": True}

            update_data: dict[str, Any] = {}
            if data.get("username") and data["username"] != account.email:
                existing_account = await transaction.admin.find_unique(
                    where={"email": data["username"]}
                )
                if existing_account is not None:
                    raise AdminAccountConflict(
                        "An administrator account with this email already exists"
                    )
            for key, model_field in (
                ("username", "email"),
                ("permissions", "permissions"),
                ("assignedBranchId", "assignedBranchId"),
                ("isActive", "isActive"),
            ):
                if key in data:
                    update_data[model_field] = data[key]
            if "password" in data:
                update_data["password"] = generate_password_hash(data["password"])
                update_data["mustChangePassword"] = True
            if "assignedBranchId" in update_data:
                branch = await transaction.branch.find_unique(
                    where={"id": update_data["assignedBranchId"]}
                )
                if branch is None or not branch.isActive:
                    raise ValueError("Selected branch is unavailable")
            updated = await transaction.admin.update(
                where={"id": account_id},
                data=update_data,
            )
            await _write_audit_log(
                transaction,
                identity,
                "admin_account_updated",
                "Admin",
                updated.id,
                updated.assignedBranchId,
                {
                    "before": before,
                    "after": _admin_account_response(updated),
                    "passwordReset": "password" in data,
                },
            )
            return {"item": _admin_account_response(updated)}

    try:
        result = _db(update_account)
    except AdminAccountConflict as exception:
        return _json_error(str(exception), 409)
    except ValueError as exception:
        return _json_error(str(exception), 400)
    except Exception:
        logger.exception("Could not update administrator account %s", account_id)
        return _json_error("Could not update administrator account", 500)
    if result is None:
        return _json_error("Administrator account not found", 404)
    return jsonify(result)


@api.post("/admin/branches/<int:branch_id>/manager-access")
def assign_branch_manager_access(branch_id: int):
    identity, permission_error = _require_super_admin()
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    data = request.get_json(silent=True)
    if not isinstance(data, dict) or set(data) != {"staffId", "password"}:
        return _json_error("staffId and password are required", 400)
    staff_id = data["staffId"]
    password = data["password"]
    if not isinstance(staff_id, str) or not staff_id.strip():
        return _json_error("A staff member is required", 400)
    if not isinstance(password, str) or not 14 <= len(password) <= 128:
        return _json_error("Temporary password must be between 14 and 128 characters", 400)

    async def assign_manager(client: Prisma):
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            branch = await transaction.branch.find_unique(where={"id": branch_id})
            if branch is None or not branch.isActive:
                raise ValueError("Selected branch is unavailable")
            staff = await transaction.staffmember.find_unique(where={"id": staff_id})
            if staff is None:
                return None, None
            if str(staff.status or "").lower() != "active":
                raise ValueError("Only active staff can be assigned as branch managers")
            email = (staff.email or "").strip().lower()
            if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
                raise ValueError("The selected staff member must have a valid email address")

            customer = await transaction.customer.find_unique(where={"email": email})
            super_admin = await transaction.superadmin.find_unique(where={"email": email})
            if customer is not None or super_admin is not None:
                raise AdminAccountConflict(
                    "This email is already used by another account role; use a different staff email"
                )

            account = await transaction.admin.find_unique(where={"email": email})
            staff_before = {
                "id": staff.id,
                "branchId": staff.branchId,
                "role": staff.role,
                "email": staff.email,
            }
            updated_staff = await transaction.staffmember.update(
                where={"id": staff_id},
                data=_prepare_model_data("staffmember", {
                    "branchId": branch_id,
                    "role": "Branch Manager",
                    "email": email,
                }, creating=False),
            )
            account_data = {
                "password": generate_password_hash(password),
                "permissions": [
                    "manage_orders",
                    "manage_inventory",
                    "view_customers",
                    "view_reports",
                ],
                "assignedBranchId": branch_id,
                "isActive": True,
                "mustChangePassword": True,
            }
            if account is None:
                account = await transaction.admin.create(data={
                    "email": email,
                    **account_data,
                })
                action = "branch_manager_account_created"
                before = None
            else:
                before = _admin_account_response(account)
                account = await transaction.admin.update(
                    where={"id": account.id},
                    data=account_data,
                )
                action = "branch_manager_account_reassigned"
            await _write_audit_log(
                transaction,
                identity,
                action,
                "Admin",
                account.id,
                branch_id,
                {
                    "before": before,
                    "after": _admin_account_response(account),
                    "staffBefore": staff_before,
                    "staffAfter": {
                        "id": updated_staff.id,
                        "branchId": updated_staff.branchId,
                        "role": updated_staff.role,
                        "email": updated_staff.email,
                    },
                    "passwordReset": True,
                },
            )
            return updated_staff, account

    try:
        staff, account = _db(assign_manager)
    except AdminAccountConflict as error:
        return _json_error(str(error), 409)
    except ValueError as error:
        return _json_error(str(error), 400)
    except Exception:
        logger.exception("Could not assign a branch manager for branch %s", branch_id)
        return _json_error("Could not assign the branch manager or create credentials", 500)
    if staff is None or account is None:
        return _json_error("Staff member not found", 404)
    return jsonify({
        "staff": _serialize(staff),
        "account": _admin_account_response(account),
    }), 201


def _authorize_resource(resource: dict[str, Any], write: bool = False):
    identity = _current_identity()
    if identity is None:
        return _json_error("Administrator authentication required", 401)
    if identity.get("role") not in {"admin", "super_admin"}:
        return _json_error("Administrator permissions required", 403)
    try:
        if not _refresh_admin_identity(identity):
            return _json_error("Administrator account is unavailable", 401)
    except Exception:
        logger.exception("Could not verify administrator access")
        return _json_error("Could not verify administrator access", 503)
    if identity.get("mustChangePassword"):
        return _json_error("Change the temporary password before continuing", 403)
    if identity["role"] == "super_admin":
        if write and resource.get("read_only"):
            return _json_error("This resource is read-only", 405)
        return None
    if write and resource.get("read_only"):
        return _json_error("This resource is read-only", 405)
    permission = resource.get("permission")
    if identity["role"] == "admin" and not isinstance(identity.get("branchId"), int):
        return _json_error("This admin account has no assigned branch", 403)
    if write and resource["model"] == "customcakerequest":
        return _json_error("Only super administrators can update custom cake requests", 403)
    if permission is None:
        return _json_error("This operation is restricted to super administrators", 403)
    permissions = set(identity.get("permissions") or [])
    can_read_customer_data = (
        identity["role"] == "admin"
        and resource["model"] in {"customer", "customerfeedback"}
        and not write
        and bool(permissions.intersection({"view_customers", "manage_orders", "manage_customers"}))
    )
    if permission not in permissions and not can_read_customer_data:
        return _json_error("Insufficient permissions", 403)
    if write and resource["model"] in {
        "customer", "product", "promotion", "cateringpackage",
    }:
        if resource["model"] == "customer" and request.method == "PATCH":
            return None
        if resource["model"] != "product" or request.method != "PATCH":
            return _json_error("This operation is restricted to super administrators", 403)
    return None


def _validated_data(resource: dict[str, Any], *, include_id: bool = False):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, _json_error("A JSON object is required", 400)
    if resource["model"] == "order":
        protected_order_fields = {"paymentStatus"}
        if request.method == "PATCH":
            protected_order_fields.update({
                "customerId",
                "subtotal",
                "discountAmount",
                "taxAmount",
                "totalAmount",
                "paymentMethod",
            })
        protected = set(data) & protected_order_fields
        if protected:
            return None, _json_error(
                "Payment status cannot be set through this endpoint"
                if protected == {"paymentStatus"}
                else "Payment status, order ownership, and totals cannot be changed through this endpoint",
                400,
            )
    allowed = resource["fields"] | ({"id"} if include_id else set())
    unknown = set(data) - allowed
    if unknown:
        return None, _json_error(
            "Unsupported fields: " + ", ".join(sorted(unknown)), 400
        )
    if resource["model"] == "portfolioimage" and "imageUrl" in data:
        image_url = data["imageUrl"]
        if not isinstance(image_url, str) or len(image_url) > 2_800_000:
            return None, _json_error("Portfolio images must be no larger than 2 MB", 400)
        if not image_url.startswith(("https://", "http://", "/", "./", "../", "assets/")):
            return None, _json_error("Portfolio image URLs must use a supported image path", 400)
    if resource["model"] == "customizationoption" and data.get("price") is not None:
        try:
            price = Decimal(str(data["price"]))
        except (InvalidOperation, TypeError, ValueError):
            return None, _json_error("Base price must be a valid amount", 400)
        if not price.is_finite() or not Decimal("0") <= price <= Decimal("1000000"):
            return None, _json_error("Base price must be between 0 and 1,000,000", 400)
        data["price"] = price.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return data, None


@api.post("/admin/pos-sales")
def create_pos_sale():
    order_permission_error = _authorize_resource(RESOURCES["orders"], write=True)
    if order_permission_error:
        return order_permission_error
    inventory_permission_error = _authorize_resource(
        RESOURCES["branch-inventory"], write=True
    )
    if inventory_permission_error:
        return inventory_permission_error
    customer_permission_error = _authorize_resource(RESOURCES["customers"])
    if customer_permission_error:
        return customer_permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    data = request.get_json(silent=True)
    supported_fields = {
        "branchId", "customerId", "paymentMethod", "cashierConfirmed",
        "discountType", "discountValue", "items",
    }
    if not isinstance(data, dict) or set(data) - supported_fields:
        return _json_error("A valid POS sale is required", 400)
    branch_id = data.get("branchId")
    if not isinstance(branch_id, int) or isinstance(branch_id, bool):
        return _json_error("Select a branch before checkout", 400)
    identity = _current_identity()
    try:
        session_branch_id = _branch_id_for_identity(identity)
    except ValueError as error:
        return _json_error(str(error), 403)
    if identity["role"] == "admin" and branch_id != session_branch_id:
        return _json_error("You can only sell from your assigned branch", 403)
    if identity["role"] == "super_admin" and session_branch_id != branch_id:
        return _json_error("Select this branch before completing a sale", 403)
    if data.get("cashierConfirmed") is not True:
        return _json_error("Confirm that payment was received before checkout", 400)

    payment_method = str(data.get("paymentMethod") or "").strip().lower()
    if payment_method not in {"cash", "card", "gcash"}:
        return _json_error("Choose a supported payment method", 400)
    discount_type = str(data.get("discountType") or "none").strip().lower()
    if discount_type not in {"none", "senior", "pwd", "custom"}:
        return _json_error("Choose a supported discount type", 400)
    try:
        discount_value = Decimal(str(data.get("discountValue", 0)))
    except (TypeError, ValueError, InvalidOperation):
        return _json_error("Discount must be a percentage from 0 to 100", 400)
    if not discount_value.is_finite() or not Decimal("0") <= discount_value <= Decimal("100"):
        return _json_error("Discount must be a percentage from 0 to 100", 400)

    customer_id = data.get("customerId")
    if customer_id is not None and (
        not isinstance(customer_id, int) or isinstance(customer_id, bool)
    ):
        return _json_error("Customer id must be an integer", 400)
    items = data.get("items")
    if not isinstance(items, list) or not items or len(items) > 100:
        return _json_error("A sale must contain between 1 and 100 items", 400)

    normalized_items: list[dict[str, Any]] = []
    product_quantities: dict[int, int] = {}
    for item in items:
        if not isinstance(item, dict):
            return _json_error("Each sale item must be an object", 400)
        quantity = item.get("quantity")
        if (
            not isinstance(quantity, int)
            or isinstance(quantity, bool)
            or quantity < 1
            or quantity > 100
        ):
            return _json_error("Item quantities must be between 1 and 100", 400)
        product_id = item.get("productId")
        custom = item.get("custom")
        if product_id is not None:
            if (
                not isinstance(product_id, int)
                or isinstance(product_id, bool)
                or set(item) != {"productId", "quantity"}
            ):
                return _json_error("Product sale items are invalid", 400)
            product_quantities[product_id] = product_quantities.get(product_id, 0) + quantity
            normalized_items.append({"productId": product_id, "quantity": quantity})
            continue
        if set(item) != {"custom", "quantity"} or not isinstance(custom, dict):
            return _json_error("Custom sale items are invalid", 400)
        if set(custom) != {"name", "price", "details"}:
            return _json_error("Custom sale item details are invalid", 400)
        name = custom.get("name")
        details = custom.get("details")
        if (
            not isinstance(name, str)
            or not name.strip()
            or len(name.strip()) > 200
            or not isinstance(details, dict)
            or set(details) - {
                "cakeType", "size", "flavor", "theme", "instructions", "pickupDate",
            }
            or any(not isinstance(value, str) or len(value) > 500 for value in details.values())
        ):
            return _json_error("Custom sale item details are invalid", 400)
        if details.get("pickupDate"):
            try:
                date.fromisoformat(details["pickupDate"])
            except ValueError:
                return _json_error("Custom cake pickup date must be a valid ISO date", 400)
        try:
            price = Decimal(str(custom.get("price"))).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
        except (InvalidOperation, TypeError, ValueError):
            return _json_error("Custom item price must be a valid amount", 400)
        if not price.is_finite() or not Decimal("0") < price <= Decimal("1000000"):
            return _json_error("Custom item price must be greater than zero", 400)
        normalized_items.append({
            "custom": {
                "name": name.strip(),
                "price": price,
                "details": details,
            },
            "quantity": quantity,
        })

    now = datetime.now().astimezone()
    walk_in_email = "walk-in@angelizcakes.invalid"

    async def create_sale(client: Prisma):
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            branch = await transaction.branch.find_unique(where={"id": branch_id})
            if branch is None or not branch.isActive:
                raise ValueError("Selected branch is unavailable")

            if customer_id is None:
                customer = await transaction.customer.find_unique(
                    where={"email": walk_in_email}
                )
                if customer is None:
                    customer = await transaction.customer.create(data={
                        "email": walk_in_email,
                        "name": "Walk-in Customer",
                        "channel": "Walk-in",
                    })
                elif customer.name != "Walk-in Customer" or customer.channel != "Walk-in":
                    raise ValueError("The reserved walk-in customer profile is unavailable")
            else:
                customer = await transaction.customer.find_unique(
                    where={"id": customer_id}
                )
                if customer is not None and customer.email != walk_in_email:
                    customer_branch = await transaction.customer.find_first(
                        where={
                            "id": customer.id,
                            **_branch_filter_for_model("customer", branch_id),
                        }
                    )
                    if customer_branch is None:
                        raise ValueError("Selected customer is unavailable at this branch")
            if customer is None or not customer.isActive or customer.isBlocked:
                raise ValueError("Selected customer is unavailable")

            line_items = []
            receipt_items = []
            subtotal = Decimal("0.00")
            for item in normalized_items:
                quantity = item["quantity"]
                product_id = item.get("productId")
                if product_id is not None:
                    inventory = await transaction.branchinventory.find_first(
                        where={"branchId": branch_id, "productId": product_id}
                    )
                    product = await transaction.product.find_unique(
                        where={"id": product_id}
                    )
                    if (
                        inventory is None
                        or product is None
                        or not product.isActive
                        or not product.showPOS
                        or product.allowCustomization
                    ):
                        raise ValueError("A selected product is unavailable for POS at this branch")
                    if inventory.quantity < product_quantities[product_id]:
                        raise ValueError(
                            f"Not enough stock for {product.name}; refresh inventory and try again"
                        )
                    price = Decimal(str(inventory.price)).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                    line_total = (price * quantity).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                    line_items.append({
                        "productId": product_id,
                        "quantity": quantity,
                        "pricePerUnit": price,
                        "subtotal": line_total,
                        "customizations": None,
                    })
                    receipt_items.append({
                        "name": product.name,
                        "quantity": quantity,
                        "pricePerUnit": str(price),
                        "subtotal": str(line_total),
                    })
                else:
                    custom = item["custom"]
                    price = custom["price"]
                    line_total = (price * quantity).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                    line_items.append({
                        "productId": None,
                        "quantity": quantity,
                        "pricePerUnit": price,
                        "subtotal": line_total,
                        "customizations": " · ".join([
                            custom["name"],
                            *(
                                f"{key}: {value}"
                                for key, value in custom["details"].items()
                                if value
                            ),
                        ]),
                    })
                    receipt_items.append({
                        "name": custom["name"],
                        "quantity": quantity,
                        "pricePerUnit": str(price),
                        "subtotal": str(line_total),
                    })
                subtotal += line_total

            subtotal = subtotal.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            discount_percent = (
                Decimal("20")
                if discount_type in {"senior", "pwd"}
                else discount_value
                if discount_type == "custom"
                else Decimal("0")
            )
            discount_amount = (subtotal * discount_percent / Decimal("100")).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            total = subtotal - discount_amount
            order = await transaction.order.create(data=_prepare_model_data(
                "order",
                {
                    "orderNumber": f"POS-{secrets.token_hex(3).upper()}",
                    "orderType": "pos",
                    "customerId": customer.id,
                    "branchId": branch_id,
                    "status": "completed",
                    "productionStatus": "Completed",
                    "orderDate": now,
                    "isPickup": True,
                    "subtotal": subtotal,
                    "discountAmount": discount_amount,
                    "taxAmount": Decimal("0.00"),
                    "totalAmount": total,
                    "paymentMethod": payment_method,
                    "paymentStatus": "completed",
                    "specialInstructions": (
                        f"POS discount: {discount_type}"
                        if discount_type != "none"
                        else None
                    ),
                    "channel": "pos",
                    "createdBy": identity.get("email"),
                },
                creating=True,
            ))
            for line_item in line_items:
                await transaction.orderitem.create(data=_prepare_model_data(
                    "orderitem",
                    {"orderId": order.id, **line_item},
                    creating=True,
                ))

            for product_id, quantity in product_quantities.items():
                inventory = await transaction.branchinventory.find_first(
                    where={"branchId": branch_id, "productId": product_id}
                )
                if inventory is None:
                    raise ValueError("A selected product is unavailable at this branch")
                result = await transaction.branchinventory.update_many(
                    where={"id": inventory.id, "quantity": {"gte": quantity}},
                    data={"quantity": {"decrement": quantity}},
                )
                if result != 1:
                    raise ValueError(
                        "Stock changed during checkout; refresh inventory and try again"
                    )
                # FEFO deduction from InventoryLot rows (earliest-expiring batch first)
                remaining_to_deduct = int(quantity)
                lots = await transaction.inventorylot.find_many(
                    where={"branchId": branch_id, "productId": product_id, "quantity": {"gt": 0}},
                    order=[{"expiresAt": "asc"}, {"receivedAt": "asc"}, {"id": "asc"}],
                )
                for lot in lots:
                    if remaining_to_deduct <= 0:
                        break
                    deduct = min(int(lot.quantity or 0), remaining_to_deduct)
                    if deduct > 0:
                        await transaction.inventorylot.update(
                            where={"id": lot.id},
                            data={"quantity": {"decrement": deduct}},
                        )
                        remaining_to_deduct -= deduct

            await transaction.customer.update(
                where={"id": customer.id},
                data={
                    "totalSpent": {"increment": total},
                    "orderCount": {"increment": 1},
                    "lastOrderDate": now,
                },
            )
            await _write_audit_log(
                transaction,
                identity,
                "pos_sale_completed",
                "Order",
                order.id,
                branch_id,
                {
                    "paymentMethod": payment_method,
                    "itemCount": sum(item["quantity"] for item in normalized_items),
                    "total": str(total),
                },
            )
            return {
                "id": order.id,
                "orderNumber": order.orderNumber,
                "branchId": branch_id,
                "customerId": customer.id,
                "customerName": customer.name,
                "subtotal": str(subtotal),
                "discountAmount": str(discount_amount),
                "totalAmount": str(total),
                "paymentMethod": payment_method,
                "paymentStatus": "completed",
                "items": receipt_items,
            }

    try:
        result = _db(create_sale)
    except ValueError as error:
        return _json_error(str(error), 400)
    except Exception:
        logger.exception("Could not complete POS sale for branch %s", branch_id)
        return _json_error("Could not complete the sale; no changes were saved", 500)
    return jsonify({"item": result}), 201


@api.get("/admin/pos-summary")
def get_pos_summary():
    permission_error = _authorize_resource(RESOURCES["orders"])
    if permission_error:
        return permission_error
    try:
        branch_id = int(request.args.get("branchId", ""))
    except ValueError:
        return _json_error("Select a branch to view POS totals", 400)
    identity = _current_identity()
    try:
        session_branch_id = _branch_id_for_identity(identity)
    except ValueError as error:
        return _json_error(str(error), 403)
    if session_branch_id != branch_id:
        return _json_error("Select this branch before viewing POS totals", 403)

    manila_timezone = timezone(timedelta(hours=8))
    today = datetime.now(manila_timezone).date()
    start = datetime.combine(today, datetime.min.time()).replace(tzinfo=manila_timezone)
    end = start + timedelta(days=1)

    async def load_summary(client: Prisma):
        orders = await client.order.find_many(
            where={
                "branchId": branch_id,
                "channel": "pos",
                "paymentStatus": "completed",
                "orderDate": {"gte": start, "lt": end},
            },
            include={"items": True},
        )
        total_sales = sum(
            (Decimal(str(order.totalAmount)) for order in orders),
            Decimal("0.00"),
        )
        cash_sales = sum(
            (
                Decimal(str(order.totalAmount))
                for order in orders
                if str(order.paymentMethod or "").lower() == "cash"
            ),
            Decimal("0.00"),
        )
        items_sold = sum(
            int(it.quantity or 0)
            for order in orders
            for it in (order.items or [])
        )
        return {
            "sales": str(total_sales),
            "transactions": len(orders),
            "cashSales": str(cash_sales),
            "itemsSold": items_sold,
        }

    try:
        summary = _db(load_summary)
    except Exception:
        logger.exception("Could not load POS totals for branch %s", branch_id)
        return _json_error("Could not load POS totals", 500)
    return jsonify({"summary": summary})


@api.post("/admin/orders/walk-in")
def create_admin_walk_in_cake_order():
    return _json_error("Cake and package bookings are strictly for registered customer accounts on the Storefront.", 403)


def _legacy_disabled_walk_in_order():
    permission_error = _authorize_resource(RESOURCES["orders"], write=True)
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    identity = _current_identity()
    try:
        session_branch_id = _branch_id_for_identity(identity)
    except ValueError as error:
        return _json_error(str(error), 403)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    order_type = str(data.get("orderType") or "menu").strip().lower()
    if order_type not in {"menu", "custom-cake"}:
        return _json_error("orderType must be 'menu' or 'custom-cake'", 400)

    branch_id = session_branch_id or data.get("branchId")
    if isinstance(branch_id, bool) or not isinstance(branch_id, int) or branch_id < 1:
        return _json_error("A valid branch is required", 400)

    customer_name = str(data.get("customerName") or "").strip()
    customer_email = str(data.get("customerEmail") or "").strip().lower()
    customer_phone = str(data.get("customerPhone") or "").strip()
    if not customer_name:
        return _json_error("Customer name is required", 400)
    if not customer_email:
        customer_email = f"walkin-{secrets.token_hex(4)}@walkin.angeliz.local"

    delivery_date_raw = data.get("deliveryDate") or data.get("requestedDate")
    delivery_date = None
    if isinstance(delivery_date_raw, str) and delivery_date_raw.strip():
        try:
            delivery_date = datetime.combine(date.fromisoformat(delivery_date_raw.strip()[:10]), datetime.min.time())
        except ValueError:
            return _json_error("deliveryDate must be an ISO date", 400)
    if order_type == "custom-cake" and delivery_date is None:
        delivery_date = datetime.combine(date.today() + timedelta(days=3), datetime.min.time())

    payment_method = str(data.get("paymentMethod") or "Cash on delivery / pickup").strip()[:64]
    is_pickup = bool(data.get("isPickup")) or str(data.get("fulfillment") or "").strip().lower() == "pickup"
    is_for_someone_else = bool(data.get("isForSomeoneElse"))

    async def save_walk_in(client: Prisma):
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            branch = await transaction.branch.find_unique(where={"id": branch_id})
            if branch is None or not branch.isActive:
                raise ValueError("Selected branch is unavailable")

            customer = await transaction.customer.find_unique(where={"email": customer_email})
            if customer is None:
                customer = await transaction.customer.create(data=_prepare_model_data(
                    "customer",
                    {
                        "name": customer_name,
                        "email": customer_email,
                        "phone": customer_phone or None,
                        "isActive": True,
                    },
                    creating=True,
                ))

            active_promos = await transaction.promotion.find_many(where={"isActive": True})
            now_utc = datetime.now(timezone.utc)
            order_number = f"BA-{secrets.token_hex(3).upper()}"
            ref_number = f"REF-{secrets.token_hex(4).upper()}"

            if order_type == "menu":
                sku = str(data.get("sku") or "").strip()
                qty = max(1, min(100, int(data.get("quantity") or 1)))
                product = await transaction.product.find_first(
                    where={"OR": [{"sku": sku}, {"id": int(sku) if sku.isdigit() else -1}], "isActive": True}
                )
                if product is None:
                    raise ValueError("Selected preset cake was not found")
                unit_price = Decimal(str(product.basePrice or 0))
                subtotal = (unit_price * qty).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                discount_amount = _compute_best_promo_discount(
                    active_promos,
                    subtotal,
                    [str(product.subCategory or "").strip(), str(product.category or "").strip()],
                    now_utc,
                )
                total = max(Decimal("0.00"), (subtotal - discount_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                retouches = data.get("retouches") if isinstance(data.get("retouches"), dict) else None
                order = await transaction.order.create(data=_prepare_model_data(
                    "order",
                    {
                        "orderNumber": order_number,
                        "referenceNumber": ref_number,
                        "orderType": "menu",
                        "customerId": customer.id,
                        "branchId": branch_id,
                        "status": "pending",
                        "productionStatus": "Preparing",
                        "deliveryDate": delivery_date,
                        "deliveryTime": str(data.get("deliveryTime") or "").strip() or None,
                        "deliveryAddress": str(data.get("deliveryAddress") or "").strip() or None,
                        "isPickup": is_pickup,
                        "isForSomeoneElse": is_for_someone_else,
                        "recipientName": str(data.get("recipientName") or "").strip() or None if is_for_someone_else else None,
                        "recipientPhone": str(data.get("recipientContact") or "").strip() or None if is_for_someone_else else None,
                        "recipientAddress": str(data.get("recipientAddress") or "").strip() or None if is_for_someone_else else None,
                        "giftMessage": str(data.get("giftMessage") or "").strip() or None if is_for_someone_else else None,
                        "subtotal": subtotal,
                        "discountAmount": discount_amount,
                        "totalAmount": total,
                        "paymentMethod": payment_method,
                        "paymentStatus": "pending",
                        "specialInstructions": str(data.get("specialInstructions") or "").strip() or None,
                        "additionalInformation": str(data.get("additionalInformation") or "").strip() or None,
                        "retouches": retouches,
                        "channel": "branch",
                        "createdBy": identity.get("email"),
                    },
                    creating=True,
                ))
                await transaction.orderitem.create(data=_prepare_model_data(
                    "orderitem",
                    {
                        "orderId": order.id,
                        "productId": product.id,
                        "quantity": qty,
                        "pricePerUnit": unit_price,
                        "subtotal": subtotal,
                        "customizations": str(data.get("dedicationName") or "").strip() or None,
                    },
                    creating=True,
                ))
            else:
                all_active_options = await transaction.customizationoption.find_many(where={"isActive": True})
                def _find_opt(field_names: tuple[str, ...], val: Any):
                    norm = str(val or "").strip().lower()
                    if not norm:
                        return None
                    lowered = {f.lower() for f in field_names}
                    return next(
                        (
                            opt for opt in all_active_options
                            if str(opt.field or "").strip().lower() in lowered
                            and (str(opt.displayName or "").strip().lower() == norm or str(opt.value or "").strip().lower() == norm)
                        ),
                        None,
                    )
                occasion_val = str(data.get("occasion") or "Celebration").strip()
                theme_val = str(data.get("theme") or "Custom").strip()
                structure_val = str(data.get("structureType") or "Tier").strip()
                is_layer_mode = structure_val.lower() == "layer"
                layers_val = str(data.get("layers") or "").strip() if is_layer_mode else None
                tiers_val = str(data.get("tiers") or "").strip() if not is_layer_mode else None
                flavor_val = str(data.get("flavor") or "Signature").strip()
                base_frosting_val = str(data.get("baseFrosting") or data.get("frosting") or "Buttercream").strip()
                outer_finish_val = str(data.get("outerFinish") or "").strip() or None
                raw_add_ons = data.get("addOns")
                if isinstance(raw_add_ons, list):
                    add_ons_items = [str(item or "").strip() for item in raw_add_ons if str(item or "").strip()]
                elif isinstance(raw_add_ons, str) and raw_add_ons.strip():
                    add_ons_items = [p.strip() for p in raw_add_ons.split(",") if p.strip()]
                else:
                    add_ons_items = []
                add_ons_val = ", ".join(add_ons_items) if add_ons_items else None
                raw_step_notes = data.get("stepNotes")
                step_notes_val = raw_step_notes if isinstance(raw_step_notes, dict) and raw_step_notes else None
                size_val = str(data.get("size") or "Standard").strip()

                occ_opt = _find_opt(("occasion",), occasion_val)
                thm_opt = _find_opt(("theme",), theme_val)
                lay_opt = _find_opt(("layers",), layers_val) if is_layer_mode else None
                tie_opt = _find_opt(("tiers",), tiers_val) if not is_layer_mode else None
                flv_opt = _find_opt(("flavor",), flavor_val)
                frs_opt = _find_opt(("base_frosting", "frosting"), base_frosting_val)
                out_opt = _find_opt(("outer_finish",), outer_finish_val)
                addon_opts = [o for o in (_find_opt(("add_ons", "addons"), item) for item in add_ons_items) if o is not None]
                h_opt = next((o for o in all_active_options if "per inch height" in str(o.displayName or o.value or "").lower()), None)
                w_opt = next((o for o in all_active_options if "per inch width" in str(o.displayName or o.value or "").lower()), None)
                h_rate = Decimal(str(h_opt.price or 0)) if h_opt else Decimal("0.00")
                w_rate = Decimal(str(w_opt.price or 0)) if w_opt else Decimal("0.00")

                size_price = Decimal("0.00")
                raw_dims = data.get("tierDimensions")
                if isinstance(raw_dims, list) and "baker decides" not in size_val.lower():
                    if is_layer_mode:
                        shared_w_charged = False
                        for dim in raw_dims[:6]:
                            if not isinstance(dim, dict):
                                continue
                            rh = dim.get("height")
                            if rh not in (None, ""):
                                try:
                                    vd = Decimal(str(rh))
                                    if vd.is_finite() and vd > 0:
                                        size_price += min(vd, Decimal("100")) * h_rate
                                except (TypeError, ValueError, InvalidOperation):
                                    pass
                            if not shared_w_charged:
                                rw = dim.get("width")
                                if rw not in (None, ""):
                                    try:
                                        vd = Decimal(str(rw))
                                        if vd.is_finite() and vd > 0:
                                            size_price += min(vd, Decimal("100")) * w_rate
                                            shared_w_charged = True
                                    except (TypeError, ValueError, InvalidOperation):
                                        pass
                    else:
                        for dim in raw_dims[:6]:
                            if not isinstance(dim, dict):
                                continue
                            for k, rate in (("height", h_rate), ("width", w_rate)):
                                rv = dim.get(k)
                                if rv not in (None, ""):
                                    try:
                                        vd = Decimal(str(rv))
                                        if vd.is_finite() and vd > 0:
                                            size_price += min(vd, Decimal("100")) * rate
                                    except (TypeError, ValueError, InvalidOperation):
                                        pass
                size_price = size_price.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                base_opts = [o for o in (occ_opt, thm_opt, lay_opt, tie_opt, flv_opt, frs_opt, out_opt, *addon_opts) if o is not None]
                selection_base = (sum((Decimal(str(o.price or 0)) for o in base_opts), Decimal("0.00")) + size_price).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                fulfillment_method = "pickup" if is_pickup else "delivery"
                fulf_opt = next(
                    (o for o in all_active_options if str(o.field or "").lower() == "fulfillment" and str(o.value or "").strip().lower() == fulfillment_method),
                    None,
                )
                fulfillment_fee = Decimal(str(fulf_opt.fee or 0)) if fulf_opt else Decimal("0.00")
                subtotal = (selection_base + fulfillment_fee).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                discount_amount = _compute_best_promo_discount(
                    active_promos,
                    subtotal,
                    [occasion_val, "Custom Cake", "Custom Cakes"],
                    now_utc,
                )
                total = max(Decimal("0.00"), (subtotal - discount_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                req_num = secrets.token_urlsafe(12)
                cake_req = await transaction.customcakerequest.create(data=_prepare_model_data(
                    "customcakerequest",
                    {
                        "requestNumber": req_num,
                        "branchId": branch_id,
                        "customerId": customer.id,
                        "contactName": customer_name,
                        "contactPhone": customer_phone or "Walk-in",
                        "contactEmail": customer_email,
                        "occasion": occasion_val,
                        "theme": theme_val,
                        "structureType": structure_val,
                        "size": size_val,
                        "sizePrice": size_price,
                        "tierDimensions": Json(raw_dims) if isinstance(raw_dims, list) and raw_dims else None,
                        "selectionBasePrice": selection_base,
                        "layers": layers_val,
                        "layersCount": (int(lay_opt.count) if (lay_opt and lay_opt.count) else max(1, int(data.get("layersCount") or 1))) if is_layer_mode else None,
                        "tiers": tiers_val,
                        "tiersCount": (int(tie_opt.count) if (tie_opt and tie_opt.count) else max(1, int(data.get("tiersCount") or 1))) if not is_layer_mode else None,
                        "flavor": flavor_val,
                        "baseFrosting": base_frosting_val,
                        "outerFinish": outer_finish_val,
                        "addOns": add_ons_val,
                        "stepNotes": Json(step_notes_val) if step_notes_val else None,
                        "dedication": str(data.get("dedication") or "").strip() or None,
                        "requestedDate": delivery_date,
                        "requestedTime": str(data.get("deliveryTime") or "").strip() or None,
                        "fulfillmentMethod": fulfillment_method,
                        "fulfillmentFee": fulfillment_fee,
                        "deliveryAddress": str(data.get("deliveryAddress") or "").strip() or None,
                        "isForSomeoneElse": is_for_someone_else,
                        "recipientName": str(data.get("recipientName") or "").strip() or None if is_for_someone_else else None,
                        "recipientContact": str(data.get("recipientContact") or "").strip() or None if is_for_someone_else else None,
                        "recipientAddress": str(data.get("recipientAddress") or "").strip() or None if is_for_someone_else else None,
                        "giftMessage": str(data.get("giftMessage") or "").strip() or None if is_for_someone_else else None,
                        "preferredPaymentMethod": payment_method,
                        "notes": str(data.get("notes") or "").strip() or None,
                    },
                    creating=True,
                ))
                ref_number = cake_req.requestNumber
                order = await transaction.order.create(data=_prepare_model_data(
                    "order",
                    {
                        "orderNumber": order_number,
                        "referenceNumber": ref_number,
                        "orderType": "custom-cake",
                        "customerId": customer.id,
                        "branchId": branch_id,
                        "status": "pending",
                        "productionStatus": "Preparing",
                        "deliveryDate": delivery_date,
                        "deliveryTime": str(data.get("deliveryTime") or "").strip() or None,
                        "deliveryAddress": str(data.get("deliveryAddress") or "").strip() or None,
                        "isPickup": is_pickup,
                        "isForSomeoneElse": is_for_someone_else,
                        "recipientName": str(data.get("recipientName") or "").strip() or None if is_for_someone_else else None,
                        "recipientPhone": str(data.get("recipientContact") or "").strip() or None if is_for_someone_else else None,
                        "recipientAddress": str(data.get("recipientAddress") or "").strip() or None if is_for_someone_else else None,
                        "giftMessage": str(data.get("giftMessage") or "").strip() or None if is_for_someone_else else None,
                        "subtotal": subtotal,
                        "discountAmount": discount_amount,
                        "totalAmount": total,
                        "paymentMethod": payment_method,
                        "paymentStatus": "pending",
                        "specialInstructions": str(data.get("notes") or "").strip() or None,
                        "channel": "branch",
                        "createdBy": identity.get("email"),
                    },
                    creating=True,
                ))
                await transaction.orderitem.create(data=_prepare_model_data(
                    "orderitem",
                    {
                        "orderId": order.id,
                        "customCakeRequestId": cake_req.id,
                        "quantity": 1,
                        "pricePerUnit": subtotal,
                        "subtotal": subtotal,
                        "customizations": json.dumps({
                            "requestNumber": cake_req.requestNumber,
                            "occasion": cake_req.occasion,
                            "size": cake_req.size,
                            "layers": cake_req.layers,
                            "tiers": cake_req.tiers,
                            "flavor": cake_req.flavor,
                            "frosting": cake_req.frosting,
                            "theme": cake_req.theme,
                        }),
                    },
                    creating=True,
                ))

            await transaction.customer.update(
                where={"id": customer.id},
                data={
                    "orderCount": {"increment": 1},
                    "totalSpent": {"increment": total},
                    "lastOrderDate": now_utc,
                },
            )
            return order

    try:
        created = _db(save_walk_in)
        serialized = _serialize(created)
        return jsonify({
            "item": serialized,
            "orderNumber": serialized.get("orderNumber"),
            "referenceNumber": serialized.get("referenceNumber"),
            "totalAmount": serialized.get("totalAmount"),
        }), 201
    except ValueError as error:
        return _json_error(str(error), 400)
    except Exception:
        logger.exception("Could not create walk-in cake order")
        return _json_error("Could not save cake order to database", 500)


@api.get("/admin/branch-reports/summary")
def branch_daily_report_summary():
    permission_error = _authorize_resource(RESOURCES["branch-reports"])
    if permission_error:
        return permission_error

    report_date_value = request.args.get("reportDate")
    if not report_date_value:
        return _json_error("reportDate is required", 400)
    try:
        report_date = date.fromisoformat(report_date_value)
    except ValueError:
        return _json_error("reportDate must be an ISO date", 400)

    identity = _current_identity()
    try:
        branch_id = _branch_id_for_identity(identity)
    except ValueError as error:
        return _json_error(str(error), 403)
    if branch_id is None:
        return _json_error("Select a branch before viewing its daily summary", 400)

    manila_timezone = timezone(timedelta(hours=8))
    start = datetime.combine(report_date, datetime.min.time()).replace(tzinfo=manila_timezone)
    end = start + timedelta(days=1)

    async def load_daily_orders(client: Prisma):
        branch = await client.branch.find_unique(where={"id": branch_id})
        if branch is None or not branch.isActive:
            raise ValueError("Selected branch is unavailable")
        return await client.order.find_many(where={
            "branchId": branch_id,
            "orderDate": {"gte": start, "lt": end},
        })

    try:
        orders = _db(load_daily_orders)
    except ValueError as error:
        return _json_error(str(error), 400)
    except Exception:
        logger.exception("Could not load daily order summary for branch %s", branch_id)
        return _json_error("Could not load the daily order summary", 500)

    completed_orders = [order for order in orders if order.status == "completed"]
    pending_orders = [
        order for order in orders
        if order.status in {"pending", "confirmed", "processing", "ready"}
    ]
    cancelled_orders = [
        order for order in orders if order.status in {"cancelled", "canceled"}
    ]
    paid_orders = [order for order in orders if order.paymentStatus == "completed"]
    sales = sum(
        (Decimal(str(order.totalAmount)) for order in paid_orders),
        Decimal("0.00"),
    )
    payment_totals = {
        "cash": Decimal("0.00"),
        "ewallet": Decimal("0.00"),
        "card": Decimal("0.00"),
    }
    for order in paid_orders:
        payment_method = (
            str(order.paymentMethod or "")
            .strip()
            .lower()
            .replace("-", "")
            .replace("_", "")
            .replace(" ", "")
        )
        if payment_method == "cash":
            payment_totals["cash"] += Decimal(str(order.totalAmount))
        elif payment_method in {"card", "creditcard", "debitcard"}:
            payment_totals["card"] += Decimal(str(order.totalAmount))
        elif payment_method in {"ewallet", "gcash", "maya", "paymaya", "paypal"}:
            payment_totals["ewallet"] += Decimal(str(order.totalAmount))

    pos_orders = [o for o in paid_orders if str(o.channel or "").lower() == "pos" or str(o.orderType or "").lower() == "pos"]
    pos_sales = sum((Decimal(str(o.totalAmount)) for o in pos_orders), Decimal("0.00"))

    deliveries_list = []
    try:
        async def load_day_deliveries(client: Prisma):
            return await client.inventorylot.find_many(
                where={
                    **({"branchId": branch_id} if branch_id is not None else {}),
                    "receivedAt": {"gte": start, "lt": end},
                },
                include={"product": True},
                order={"receivedAt": "desc"},
            )
        lots = _db(load_day_deliveries)
        deliveries_list = [
            {
                "id": lot.id,
                "productName": (lot.product.name if lot.product else None) or lot.itemName or f"Product #{lot.productId}",
                "quantity": int(lot.quantity or 0),
                "batchCode": lot.batchCode or "",
            }
            for lot in lots
        ]
    except Exception:
        logger.exception("Could not load daily delivery lots for branch report summary")

    summary_payload = {
        "totalOrders": len(orders),
        "completedOrders": len(completed_orders),
        "pendingOrders": len(pending_orders),
        "cancelledOrders": len(cancelled_orders),
        "totalSales": float(sales),
        "posTransactions": len(pos_orders),
        "posSales": float(pos_sales),
        "cashPayments": float(payment_totals["cash"]),
        "ewalletPayments": float(payment_totals["ewallet"]),
        "cardPayments": float(payment_totals["card"]),
        "totalTransactions": len(paid_orders),
        "deliveries": deliveries_list,
    }
    return jsonify({
        "summary": summary_payload,
        "posTransactions": len(pos_orders),
        "posSales": float(pos_sales),
        "deliveries": deliveries_list,
    })


@api.post("/admin/branch-reports")
def create_branch_daily_report():
    resource = RESOURCES["branch-reports"]
    permission_error = _authorize_resource(resource, write=True)
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    data = request.get_json(silent=True)
    allowed_fields = {"branchId", "reportDate", "reportData"}
    if not isinstance(data, dict) or set(data) - allowed_fields:
        return _json_error("A valid daily branch report is required", 400)
    if not isinstance(data.get("reportDate"), str):
        return _json_error("reportDate must be an ISO date", 400)
    try:
        report_date = date.fromisoformat(data["reportDate"])
    except ValueError:
        return _json_error("reportDate must be an ISO date", 400)

    report_data = data.get("reportData")
    if not isinstance(report_data, dict):
        return _json_error("Daily report data is required", 400)
    raw_orders = report_data.get("orders") if isinstance(report_data.get("orders"), dict) else {}
    raw_sales = report_data.get("sales") if isinstance(report_data.get("sales"), dict) else {}
    raw_cash = report_data.get("cashChecking") if isinstance(report_data.get("cashChecking"), dict) else {}
    raw_notes = report_data.get("notes")
    raw_deliveries = report_data.get("deliveryLog") if isinstance(report_data.get("deliveryLog"), list) else []

    def _safe_nonneg_int(val: Any) -> int:
        if isinstance(val, bool) or val is None or val == "":
            return 0
        n = int(val)
        if n < 0:
            raise ValueError("Counts must be non-negative")
        return n

    def _safe_amount(val: Any, *, signed: bool = False) -> float:
        if isinstance(val, bool) or val is None or val == "":
            return 0.0
        dec = Decimal(str(val))
        if not dec.is_finite() or (not signed and dec < 0):
            raise ValueError("Amounts must be valid numbers")
        return float(dec.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))

    try:
        success_cake = _safe_nonneg_int(raw_orders.get("successCake") or raw_orders.get("customCakes"))
        success_grazing = _safe_nonneg_int(raw_orders.get("successGrazing") or raw_orders.get("grazingTables"))
        success_buffet = _safe_nonneg_int(raw_orders.get("successBuffet") or raw_orders.get("pastryBuffets"))
        success_bundles = _safe_nonneg_int(raw_orders.get("successBundles") or raw_orders.get("foodBundles"))
        success_packages = _safe_nonneg_int(raw_orders.get("successPackages") or raw_orders.get("partyPackages"))
        completed_sum = success_cake + success_grazing + success_buffet + success_bundles + success_packages
        total_orders = _safe_nonneg_int(raw_orders.get("total")) or completed_sum
        completed_orders = _safe_nonneg_int(raw_orders.get("completed")) or completed_sum
        pending_orders = _safe_nonneg_int(raw_orders.get("pending"))
        cancelled_orders = _safe_nonneg_int(raw_orders.get("cancelled"))

        total_sales_val = _safe_amount(raw_sales.get("totalSales"))
        pos_tx_val = _safe_nonneg_int(raw_sales.get("posTransactions") or raw_sales.get("totalTransactions"))
        pos_sales_val = _safe_amount(raw_sales.get("posSales"))
        actual_cash_val = _safe_amount(raw_cash.get("actualCash"))
        cash_variance_val = _safe_amount(
            raw_cash.get("cashVariance") if "cashVariance" in raw_cash else (actual_cash_val - total_sales_val),
            signed=True,
        )
    except (ValueError, InvalidOperation, TypeError) as err:
        return _json_error(str(err), 400)

    if isinstance(raw_notes, dict):
        notes_text = " ".join(str(v or "").strip() for v in raw_notes.values() if str(v or "").strip())
    elif isinstance(raw_notes, str):
        notes_text = raw_notes.strip()
    else:
        notes_text = ""
    if len(notes_text) > 4000:
        return _json_error("Report notes must be no longer than 4,000 characters", 400)

    report_data = {
        "orders": {
            "total": total_orders,
            "completed": completed_orders,
            "pending": pending_orders,
            "cancelled": cancelled_orders,
            "successCake": success_cake,
            "successGrazing": success_grazing,
            "successBuffet": success_buffet,
            "successBundles": success_bundles,
            "successPackages": success_packages,
        },
        "successfulOrders": {
            "customCakes": success_cake,
            "grazingTables": success_grazing,
            "pastryBuffets": success_buffet,
            "foodBundles": success_bundles,
            "partyPackages": success_packages,
        },
        "sales": {
            "totalSales": total_sales_val,
            "posTransactions": pos_tx_val,
            "posSales": pos_sales_val,
            "actualCash": actual_cash_val,
            "cashVariance": cash_variance_val,
            "totalTransactions": pos_tx_val,
        },
        "cashChecking": {
            "actualCash": actual_cash_val,
            "cashVariance": cash_variance_val,
            "verified": bool(raw_cash.get("verified", True)),
        },
        "deliveryLog": raw_deliveries[:100],
        "notes": notes_text,
    }

    identity = _current_identity()
    try:
        branch_id = _branch_id_for_identity(identity)
    except ValueError as error:
        return _json_error(str(error), 403)
    requested_branch_id = data.get("branchId")
    if identity["role"] == "admin":
        if requested_branch_id is not None and requested_branch_id != branch_id:
            return _json_error("You can only submit a report for your assigned branch", 403)
    elif branch_id is None:
        if type(requested_branch_id) is not int or requested_branch_id <= 0:
            return _json_error("Select a branch before submitting the report", 400)
        branch_id = requested_branch_id
    elif requested_branch_id is not None and requested_branch_id != branch_id:
        return _json_error("Select a different branch using the branch selector", 403)

    report_record = {
        "branchId": branch_id,
        "reportDate": report_date.isoformat(),
        "managerName": str(identity.get("email") or "Administrator"),
        "reportData": report_data,
    }

    async def create_report(client: Prisma):
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            branch = await transaction.branch.find_unique(where={"id": branch_id})
            if branch is None or not branch.isActive:
                raise ValueError("Selected branch is unavailable")
            prepared = _prepare_model_data(
                "branchdailyreport",
                report_record,
                creating=True,
            )
            existing = await transaction.branchdailyreport.find_first(where={
                "branchId": branch_id,
                "reportDate": prepared["reportDate"],
            })
            if existing is not None:
                return None
            return await transaction.branchdailyreport.create(data=prepared)

    try:
        record = _db(create_report)
    except ValueError as error:
        return _json_error(str(error), 400)
    except Exception:
        logger.exception("Could not submit daily report for branch %s", branch_id)
        return _json_error("Could not save the daily branch report", 500)
    if record is None:
        return _json_error("A report already exists for this branch and date", 409)
    return jsonify({"item": _serialize(record)}), 201


_BRANCH_PROD_CONTROL_COL_READY = False


async def _ensure_branch_production_control_column(client: Prisma) -> None:
    global _BRANCH_PROD_CONTROL_COL_READY
    if _BRANCH_PROD_CONTROL_COL_READY:
        return
    await client.execute_raw(
        'ALTER TABLE "Branch" ADD COLUMN IF NOT EXISTS "canControlProductionStatus" BOOLEAN NOT NULL DEFAULT FALSE'
    )
    _BRANCH_PROD_CONTROL_COL_READY = True


async def _get_branch_production_control_map(client: Prisma) -> dict[int, bool]:
    await _ensure_branch_production_control_column(client)
    rows = await client.query_raw(
        'SELECT "id", "canControlProductionStatus" FROM "Branch"'
    )
    return {
        int(r["id"]): bool(r.get("canControlProductionStatus"))
        for r in (rows or [])
        if r.get("id") is not None
    }


async def _branch_can_control_production(client: Prisma, branch_id: int | None) -> bool:
    if branch_id is None:
        return False
    await _ensure_branch_production_control_column(client)
    rows = await client.query_raw(
        'SELECT "canControlProductionStatus" FROM "Branch" WHERE "id" = $1 LIMIT 1',
        int(branch_id),
    )
    if not rows:
        return False
    return bool(rows[0].get("canControlProductionStatus"))


async def _set_branch_production_control(client: Prisma, branch_id: int, enabled: bool) -> None:
    await _ensure_branch_production_control_column(client)
    await client.execute_raw(
        'UPDATE "Branch" SET "canControlProductionStatus" = $1 WHERE "id" = $2',
        bool(enabled),
        int(branch_id),
    )


DEFAULT_MAIN_BRANCH_LAT = 13.139053
DEFAULT_MAIN_BRANCH_LNG = 123.742628
SHIPPING_RATE_PER_KM = Decimal("29.00")
OUT_OF_RANGE_DELIVERY_MESSAGE = (
    "We’re sorry! This address is currently outside our delivery range "
    "(Sorsogon City Centro to Tiwi Centro). You may still choose Branch Pick-up "
    "or message us for special arrangements."
)
_DELIVERY_CORRIDOR_SPINE: list[tuple[float, float]] = [
    (12.9742, 124.0058),  # Sorsogon City Centro
    (12.9760, 123.8800),  # Castilla
    (13.1483, 123.7124),  # Daraga
    (13.139053, 123.742628),  # Legazpi City Centro (Main Branch)
    (13.2358, 123.7764),  # Sto. Domingo / Bacacay
    (13.3168, 123.7393),  # Malilipot
    (13.3586, 123.7336),  # Tabaco City
    (13.4005, 123.7042),  # Malinao
    (13.4585, 123.6798),  # Tiwi Centro
]


def _haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6_371_000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def _point_to_segment_km(
    lat: float, lng: float, a: tuple[float, float], b: tuple[float, float]
) -> float:
    # Approximate planar projection around 13.2 deg N for short corridor distances
    cos_lat = math.cos(math.radians(13.2))
    px, py = lng * 111.32 * cos_lat, lat * 110.574
    ax, ay = a[1] * 111.32 * cos_lat, a[0] * 110.574
    bx, by = b[1] * 111.32 * cos_lat, b[0] * 110.574
    dx, dy = bx - ax, by - ay
    seg_len_sq = dx * dx + dy * dy
    if seg_len_sq <= 1e-9:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / seg_len_sq))
    proj_x, proj_y = ax + t * dx, ay + t * dy
    return math.hypot(px - proj_x, py - proj_y)


def _is_within_delivery_corridor(lat: float, lng: float) -> bool:
    if not (12.940 <= lat <= 13.495 and 123.590 <= lng <= 124.070):
        return False
    min_dist_km = min(
        _point_to_segment_km(lat, lng, _DELIVERY_CORRIDOR_SPINE[i], _DELIVERY_CORRIDOR_SPINE[i + 1])
        for i in range(len(_DELIVERY_CORRIDOR_SPINE) - 1)
    )
    return min_dist_km <= 18.0


def _parse_coord(value: Any, min_val: float, max_val: float, label: str) -> tuple[float | None, str | None]:
    if value is None or value == "":
        return None, None
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None, f"Branch {label} must be a valid number"
    if not math.isfinite(parsed) or parsed < min_val or parsed > max_val:
        return None, f"Branch {label} must be between {min_val} and {max_val}"
    return parsed, None


async def _ensure_branch_coordinates_columns(client: Prisma) -> None:
    await client.execute_raw(
        'ALTER TABLE "Branch" ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION'
    )
    await client.execute_raw(
        'ALTER TABLE "Branch" ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION'
    )


async def _get_branch_coordinates_map(client: Prisma) -> dict[int, tuple[float | None, float | None]]:
    await _ensure_branch_coordinates_columns(client)
    rows = await client.query_raw(
        'SELECT "id", "latitude", "longitude" FROM "Branch" ORDER BY "id" ASC'
    )
    coords: dict[int, tuple[float | None, float | None]] = {}
    for idx, row in enumerate(rows):
        bid = int(row["id"])
        lat = row.get("latitude")
        lng = row.get("longitude")
        if idx == 0 and (lat is None or lng is None):
            lat = DEFAULT_MAIN_BRANCH_LAT
            lng = DEFAULT_MAIN_BRANCH_LNG
            try:
                await client.execute_raw(
                    'UPDATE "Branch" SET "latitude" = $1, "longitude" = $2 WHERE "id" = $3 AND "latitude" IS NULL',
                    lat,
                    lng,
                    bid,
                )
            except Exception:
                pass
        coords[bid] = (
            float(lat) if lat is not None else None,
            float(lng) if lng is not None else None,
        )
    return coords


async def _set_branch_coordinates(
    client: Prisma,
    branch_id: int,
    latitude: float | None,
    longitude: float | None,
    *,
    update_lat: bool = True,
    update_lng: bool = True,
) -> None:
    await _ensure_branch_coordinates_columns(client)
    if update_lat and update_lng:
        await client.execute_raw(
            'UPDATE "Branch" SET "latitude" = $1, "longitude" = $2 WHERE "id" = $3',
            latitude,
            longitude,
            int(branch_id),
        )
    elif update_lat:
        await client.execute_raw(
            'UPDATE "Branch" SET "latitude" = $1 WHERE "id" = $2',
            latitude,
            int(branch_id),
        )
    elif update_lng:
        await client.execute_raw(
            'UPDATE "Branch" SET "longitude" = $1 WHERE "id" = $2',
            longitude,
            int(branch_id),
        )


async def _ensure_notification_role_read_columns(client: Prisma) -> None:
    await client.execute_raw(
        'ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "isReadByOwner" BOOLEAN'
    )
    await client.execute_raw(
        'ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "isReadByBranch" BOOLEAN'
    )


async def _get_notification_role_read_map(
    client: Prisma, notification_ids: list[str]
) -> dict[str, tuple[bool | None, bool | None]]:
    if not notification_ids:
        return {}
    await _ensure_notification_role_read_columns(client)
    rows = await client.query_raw(
        'SELECT "id", "isRead", "isReadByOwner", "isReadByBranch" FROM "Notification" WHERE "id" = ANY($1::text[])',
        notification_ids,
    )
    out: dict[str, tuple[bool | None, bool | None]] = {}
    for row in rows:
        nid = str(row["id"])
        fallback = bool(row.get("isRead"))
        owner_read = row.get("isReadByOwner")
        branch_read = row.get("isReadByBranch")
        out[nid] = (
            bool(owner_read) if owner_read is not None else fallback,
            bool(branch_read) if branch_read is not None else fallback,
        )
    return out


async def _set_notification_role_read(
    client: Prisma, notification_id: str, role: str, is_read: bool
) -> None:
    await _ensure_notification_role_read_columns(client)
    if role == "super_admin":
        await client.execute_raw(
            'UPDATE "Notification" SET "isReadByOwner" = $1 WHERE "id" = $2',
            bool(is_read),
            str(notification_id),
        )
    else:
        await client.execute_raw(
            'UPDATE "Notification" SET "isReadByBranch" = $1 WHERE "id" = $2',
            bool(is_read),
            str(notification_id),
        )


def _http_get_json(url: str, timeout: float = 6.0) -> Any:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "AngelizCakesStorefront/1.0 (https://angelizcakes.local)",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _format_photon_feature(feat: dict[str, Any]) -> dict[str, Any] | None:
    geom = feat.get("geometry") or {}
    coords = geom.get("coordinates") or []
    if len(coords) < 2:
        return None
    lng, lat = float(coords[0]), float(coords[1])
    props = feat.get("properties") or {}
    parts = []
    for key in ("name", "street", "district", "locality", "city", "county", "state"):
        val = str(props.get(key) or "").strip()
        if val and val not in parts:
            parts.append(val)
    label = ", ".join(parts) if parts else f"{lat:.5f}, {lng:.5f}"
    subtitle_parts = [
        str(props.get(k) or "").strip()
        for k in ("city", "county", "state")
        if str(props.get(k) or "").strip()
    ]
    subtitle = ", ".join(dict.fromkeys(subtitle_parts))
    return {
        "label": label,
        "subtitle": subtitle or "Philippines",
        "lat": round(lat, 6),
        "lng": round(lng, 6),
        "inRange": _is_within_delivery_corridor(lat, lng),
    }


def _search_addresses_osm(query: str) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    seen: set[str] = set()

    def _add(item: dict[str, Any] | None) -> None:
        if not item:
            return
        key = item["label"].lower()
        if key in seen:
            return
        seen.add(key)
        results.append(item)

    # 1. Photon biased to Sorsogon City Centro -> Tiwi Centro corridor
    try:
        params = urllib.parse.urlencode({
            "q": query,
            "bbox": "123.590,12.940,124.070,13.495",
            "lat": str(DEFAULT_MAIN_BRANCH_LAT),
            "lon": str(DEFAULT_MAIN_BRANCH_LNG),
            "limit": "7",
            "lang": "en",
        })
        payload = _http_get_json(f"https://photon.komoot.io/api/?{params}", timeout=5.0)
        for feat in payload.get("features") or []:
            _add(_format_photon_feature(feat))
    except Exception:
        logger.debug("Corridor Photon autocomplete lookup failed for %r", query)

    # 2. If few results, also check broader Philippines via Nominatim so out-of-range places still give polite feedback
    if len(results) < 3:
        try:
            params = urllib.parse.urlencode({
                "q": query,
                "format": "json",
                "addressdetails": "1",
                "countrycodes": "ph",
                "limit": "6",
            })
            rows = _http_get_json(f"https://nominatim.openstreetmap.org/search?{params}", timeout=5.0)
            if isinstance(rows, list):
                for row in rows:
                    try:
                        lat = float(row["lat"])
                        lng = float(row["lon"])
                    except (KeyError, TypeError, ValueError):
                        continue
                    disp = str(row.get("display_name") or "").strip()
                    short_parts = [p.strip() for p in disp.split(",") if p.strip()][:4]
                    _add({
                        "label": ", ".join(short_parts) or disp,
                        "subtitle": ", ".join(short_parts[1:]) or "Philippines",
                        "lat": round(lat, 6),
                        "lng": round(lng, 6),
                        "inRange": _is_within_delivery_corridor(lat, lng),
                    })
        except Exception:
            logger.debug("Nominatim fallback lookup failed for %r", query)

    # Sort in-range matches first
    results.sort(key=lambda item: (0 if item["inRange"] else 1))
    return results[:7]


@api.get("/public/shipping/autocomplete")
def public_shipping_autocomplete():
    q = str(request.args.get("q") or "").strip()
    if len(q) < 2:
        return jsonify({"items": []})
    items = _search_addresses_osm(q)
    return jsonify({
        "items": items,
        "coverage": "Sorsogon City Centro to Tiwi Centro",
        "ratePerKm": float(SHIPPING_RATE_PER_KM),
    })


@api.post("/public/shipping/quote")
def public_shipping_quote():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    address = str(data.get("address") or "").strip()
    dest_lat, lat_err = _parse_coord(data.get("lat"), -90.0, 90.0, "latitude")
    dest_lng, lng_err = _parse_coord(data.get("lng"), -180.0, 180.0, "longitude")
    if lat_err or lng_err:
        return _json_error(lat_err or lng_err, 400)

    requested_branch_id = data.get("branchId")

    async def load_origin(client: Prisma):
        coords_map = await _get_branch_coordinates_map(client)
        branches = await client.branch.find_many(order={"id": "asc"})
        chosen_branch = None
        if requested_branch_id is not None:
            try:
                req_bid = int(requested_branch_id)
                chosen_branch = next((b for b in branches if b.id == req_bid), None)
            except (TypeError, ValueError):
                chosen_branch = None
        if chosen_branch is None and branches:
            chosen_branch = branches[0]
        if chosen_branch is not None:
            olat, olng = coords_map.get(chosen_branch.id, (None, None))
            if olat is not None and olng is not None:
                return olat, olng, chosen_branch.name
        return DEFAULT_MAIN_BRANCH_LAT, DEFAULT_MAIN_BRANCH_LNG, (chosen_branch.name if chosen_branch else "Main Branch")

    try:
        origin_lat, origin_lng, origin_name = _db(load_origin)
    except Exception:
        origin_lat, origin_lng, origin_name = DEFAULT_MAIN_BRANCH_LAT, DEFAULT_MAIN_BRANCH_LNG, "Main Branch"

    if dest_lat is None or dest_lng is None:
        if len(address) < 2:
            return jsonify({
                "found": False,
                "inRange": False,
                "message": "Please enter a delivery address between Sorsogon City Centro and Tiwi Centro.",
            })
        candidates = _search_addresses_osm(address)
        if not candidates:
            return jsonify({
                "found": False,
                "inRange": False,
                "message": "We couldn’t locate that address on the map. Please pick a suggested address between Sorsogon City Centro and Tiwi Centro, or include the barangay and city.",
            })
        top = candidates[0]
        dest_lat, dest_lng = float(top["lat"]), float(top["lng"])
        if not address:
            address = top["label"]

    if not _is_within_delivery_corridor(dest_lat, dest_lng):
        return jsonify({
            "found": True,
            "inRange": False,
            "message": OUT_OF_RANGE_DELIVERY_MESSAGE,
            "coverage": "Sorsogon City Centro to Tiwi Centro",
            "destination": {"lat": dest_lat, "lng": dest_lng, "address": address},
        })

    routing_source = "osrm"
    distance_meters: float | None = None
    duration_minutes: int | None = None
    try:
        osrm_url = (
            f"https://router.project-osrm.org/route/v1/driving/"
            f"{origin_lng:.6f},{origin_lat:.6f};{dest_lng:.6f},{dest_lat:.6f}?overview=false"
        )
        osrm_res = _http_get_json(osrm_url, timeout=6.0)
        routes = osrm_res.get("routes") if isinstance(osrm_res, dict) else None
        if routes and isinstance(routes[0], dict) and routes[0].get("distance") is not None:
            distance_meters = max(0.0, float(routes[0]["distance"]))
            if routes[0].get("duration") is not None:
                duration_minutes = max(1, int(round(float(routes[0]["duration"]) / 60.0)))
    except Exception:
        logger.debug("OSRM routing failed; falling back to road-adjusted haversine")

    if distance_meters is None:
        routing_source = "estimate"
        straight_m = _haversine_meters(origin_lat, origin_lng, dest_lat, dest_lng)
        distance_meters = round(straight_m * 1.25, 1)

    fee_decimal = (
        Decimal(str(distance_meters)) / Decimal("1000") * SHIPPING_RATE_PER_KM
    ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    return jsonify({
        "found": True,
        "inRange": True,
        "distanceMeters": int(round(distance_meters)),
        "distanceKm": round(distance_meters / 1000.0, 3),
        "durationMinutes": duration_minutes,
        "ratePerKm": float(SHIPPING_RATE_PER_KM),
        "shippingFee": float(fee_decimal),
        "routingSource": routing_source,
        "origin": {
            "lat": origin_lat,
            "lng": origin_lng,
            "branchName": origin_name,
        },
        "destination": {
            "lat": dest_lat,
            "lng": dest_lng,
            "address": address,
        },
    })


@api.get("/admin/branch-management")
def branch_management():
    permission_error = _authorize_resource(RESOURCES["branches"])
    if permission_error:
        return permission_error
    try:
        limit = min(max(int(request.args.get("limit", 100)), 1), 500)
        offset = int(request.args.get("offset", 0))
    except ValueError:
        return _json_error("limit and offset must be integers", 400)
    if offset < 0:
        return _json_error("offset cannot be negative", 400)

    async def find_branches(client: Prisma):
        branches, total, orders, bookings, admins, staff = await asyncio.gather(
            client.branch.find_many(
                take=limit,
                skip=offset,
                order={"name": "asc"},
            ),
            client.branch.count(),
            client.order.find_many(),
            client.cateringbooking.find_many(),
            client.admin.find_many(where={"isActive": True}),
            client.staffmember.find_many(),
        )
        staff_by_email = {
            str(s.email or "").strip().lower(): s.name
            for s in staff
            if s.email and s.name
        }
        manager_by_branch: dict[int, str] = {}
        for adm in admins:
            if adm.assignedBranchId and adm.assignedBranchId not in manager_by_branch:
                email_key = str(adm.email or "").strip().lower()
                manager_by_branch[adm.assignedBranchId] = staff_by_email.get(email_key) or adm.email
        for s in staff:
            if s.branchId and s.branchId not in manager_by_branch and "manager" in str(s.role or "").lower():
                manager_by_branch[s.branchId] = s.name

        sales_by_branch: dict[int, Decimal] = {}
        orders_by_branch: dict[int, int] = {}
        for o in orders:
            bid = o.branchId
            if not bid:
                continue
            st = str(o.status or "").lower()
            prod_st = str(o.productionStatus or "").lower()
            pay_st = str(o.paymentStatus or "").lower()
            if st == "cancelled" or prod_st == "cancelled":
                continue
            orders_by_branch[bid] = orders_by_branch.get(bid, 0) + 1
            if st == "completed" or prod_st == "completed" or pay_st in {"paid", "completed"}:
                sales_by_branch[bid] = sales_by_branch.get(bid, Decimal("0.00")) + Decimal(str(o.totalAmount or 0))
        for b in bookings:
            bid = b.branchId
            if not bid:
                continue
            st = str(b.status or "").lower()
            b_st = str(b.bookingStatus or "").lower()
            pay_st = str(b.paymentStatus or "").lower()
            if st == "cancelled" or b_st == "cancelled":
                continue
            orders_by_branch[bid] = orders_by_branch.get(bid, 0) + 1
            if st == "completed" or b_st == "completed" or pay_st in {"paid", "completed"}:
                amt = b.confirmedPrice if b.confirmedPrice is not None else b.total
                sales_by_branch[bid] = sales_by_branch.get(bid, Decimal("0.00")) + Decimal(str(amt or 0))

        prod_control_map = await _get_branch_production_control_map(client)
        coords_map = await _get_branch_coordinates_map(client)
        serialized = _serialize(branches)
        for item in serialized:
            bid = item.get("id")
            item["totalSales"] = float(sales_by_branch.get(bid, Decimal("0.00")))
            item["orderCount"] = int(orders_by_branch.get(bid, 0))
            item["managerName"] = manager_by_branch.get(bid) or "Unassigned"
            item["canControlProductionStatus"] = bool(prod_control_map.get(bid, False))
            lat, lng = coords_map.get(bid, (None, None))
            item["latitude"] = lat
            item["longitude"] = lng
        return serialized, total

    try:
        branches, total = _db(find_branches)
    except Exception:
        logger.exception("Could not load branches for management")
        return _json_error("Could not load branches", 500)
    return jsonify({
        "items": branches,
        "total": total,
        "offset": offset,
        "limit": limit,
    })


@api.patch("/admin/branch-management/<int:branch_id>")
def update_managed_branch(branch_id: int):
    permission_error = _authorize_resource(RESOURCES["branches"], write=True)
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    raw_payload = request.get_json(silent=True)
    if not isinstance(raw_payload, dict):
        return _json_error("A JSON object is required", 400)
    has_prod_control = "canControlProductionStatus" in raw_payload
    can_control_prod = raw_payload.get("canControlProductionStatus")
    if has_prod_control and type(can_control_prod) is not bool:
        return _json_error("canControlProductionStatus must be a boolean", 400)
    has_coords = ("latitude" in raw_payload) or ("longitude" in raw_payload)
    parsed_lat, lat_err = _parse_coord(raw_payload.get("latitude"), -90.0, 90.0, "latitude")
    parsed_lng, lng_err = _parse_coord(raw_payload.get("longitude"), -180.0, 180.0, "longitude")
    if has_coords and (lat_err or lng_err):
        return _json_error(lat_err or lng_err, 400)

    data, validation_error = _validated_data(RESOURCES["branches"])
    if validation_error:
        return validation_error
    data.pop("canControlProductionStatus", None)
    data.pop("latitude", None)
    data.pop("longitude", None)
    if not data and not has_prod_control and not has_coords:
        return _json_error("At least one branch field is required", 400)
    if "name" in data:
        if (
            not isinstance(data["name"], str)
            or not data["name"].strip()
            or len(data["name"].strip()) > 120
        ):
            return _json_error("Branch name must be between 1 and 120 characters", 400)
        data["name"] = data["name"].strip()
    for field, maximum_length in (("location", 255), ("phone", 40), ("email", 255)):
        if field in data and data[field] is not None:
            if not isinstance(data[field], str) or len(data[field].strip()) > maximum_length:
                return _json_error(f"Branch {field} is invalid", 400)
            data[field] = data[field].strip() or None
    if (
        "email" in data
        and data["email"]
        and not re.fullmatch(
            r"[^@\s]+@[^@\s]+\.[^@\s]+",
            data["email"],
        )
    ):
        return _json_error("Branch email must be valid", 400)
    if "isActive" in data and type(data["isActive"]) is not bool:
        return _json_error("isActive must be a boolean", 400)

    async def update_branch(client: Prisma):
        existing = await client.branch.find_unique(where={"id": branch_id})
        if existing is None:
            return None
        if "name" in data:
            duplicate = await client.branch.find_first(where={
                "name": data["name"],
                "id": {"not": branch_id},
            })
            if duplicate is not None:
                raise ValueError("A branch with this name already exists")
        if data:
            prepared = _prepare_model_data("branch", data, creating=False)
            updated = await client.branch.update(
                where={"id": branch_id},
                data=prepared,
            )
        else:
            updated = existing
        if has_prod_control:
            await _set_branch_production_control(client, branch_id, bool(can_control_prod))
        if has_coords:
            await _set_branch_coordinates(
                client,
                branch_id,
                parsed_lat,
                parsed_lng,
                update_lat=("latitude" in raw_payload),
                update_lng=("longitude" in raw_payload),
            )
        current_flag = await _branch_can_control_production(client, branch_id)
        coords_map = await _get_branch_coordinates_map(client)
        return updated, current_flag, coords_map.get(branch_id, (None, None))

    try:
        result = _db(update_branch)
    except ValueError as error:
        return _json_error(str(error), 400)
    except Exception:
        logger.exception("Could not update branch %s", branch_id)
        return _json_error("Could not update branch", 500)
    if result is None:
        return _json_error("Branch not found", 404)
    branch, current_flag, (branch_lat, branch_lng) = result
    serialized_branch = _serialize(branch)
    serialized_branch["canControlProductionStatus"] = bool(current_flag)
    serialized_branch["latitude"] = branch_lat
    serialized_branch["longitude"] = branch_lng
    return jsonify({"item": serialized_branch})


@api.route("/admin/<resource_name>", methods=["GET", "POST"])
def collection(resource_name: str):
    resource = RESOURCES.get(resource_name)
    if resource is None:
        return _json_error("Unknown resource", 404)
    permission_error = _authorize_resource(resource, write=request.method == "POST")
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    if (
        request.method == "POST"
        and resource.get("no_create")
        and resource["model"] != "portfolioimage"
    ):
        return _json_error("Records in this collection cannot be created directly", 405)
    identity = _current_identity()

    if request.method == "GET":
        try:
            limit = min(max(int(request.args.get("limit", 100)), 1), 500)
            offset = int(request.args.get("offset", 0))
        except ValueError:
            return _json_error("limit and offset must be integers", 400)
        if offset < 0:
            return _json_error("offset cannot be negative", 400)
        where: dict[str, Any] = {}
        branch_id = _branch_id_for_identity(identity)
        requested_branch = request.args.get("branchId")
        if requested_branch:
            try:
                requested_branch_id = int(requested_branch)
            except ValueError:
                return _json_error("branchId must be an integer", 400)
            if identity["role"] == "admin" and requested_branch_id != identity["branchId"]:
                return _json_error("You can only access your assigned branch", 403)
            if branch_id is not None and requested_branch_id != branch_id:
                return _json_error("Select a different branch using the branch selector", 403)
            branch_id = requested_branch_id
        branch_filter = _branch_filter_for_model(resource["model"], branch_id)
        if branch_id is not None and not branch_filter and identity["role"] == "admin":
            return _json_error("This resource is not available in a branch context", 403)
        where.update(branch_filter)
        registered_only_customers = (
            resource["model"] == "customer"
            and request.args.get("registeredOnly") == "true"
        )
        if resource["model"] == "customer":
            where["email"] = {"not": "walk-in@angelizcakes.invalid"}
        if registered_only_customers:
            where["passwordHash"] = {"not": None}

        async def find_many(client: Prisma):
            include = None
            if resource["model"] == "order":
                include = {
                    "paymentAttempts": True,
                    "customer": True,
                    "branch": True,
                    "items": {"include": {"product": True, "customCakeRequest": True}},
                }
            elif resource["model"] == "cateringbooking":
                include = {"customer": True, "branch": True}
            elif resource["model"] == "branchdailyreport":
                include = {"branch": True}
            elif resource["model"] == "staffshift":
                include = {"staff": True}
            elif resource["model"] == "customcakerequest":
                include = {
                    "customer": True,
                    "branch": True,
                    "assignedStaff": True,
                    "referenceImages": True,
                }
            elif resource["model"] in {"branchinventory", "inventorylot"}:
                include = {"product": True}
            elif resource["model"] == "customer":
                order_filter = {"branchId": branch_id} if identity["role"] == "admin" else None
                include = {
                    "orders": {
                        **({"where": order_filter} if order_filter else {}),
                        "take": 5,
                        "order_by": {"createdAt": "desc"},
                        "include": {
                            "items": {
                                "include": {"product": True, "customCakeRequest": True},
                            },
                        },
                    },
                }
            elif resource["model"] == "conversation":
                include = {
                    "customer": True,
                    "branch": True,
                    "messages": {"order_by": {"createdAt": "asc"}},
                }
            model = getattr(client, resource["model"])
            query_options = (
                {"select": {
                    "id": True,
                    "name": True,
                    "email": True,
                    "phone": True,
                    "customerSince": True,
                    "birthday": True,
                    "totalSpent": True,
                    "orderCount": True,
                    "lastOrderDate": True,
                    "favoriteProducts": True,
                    "tags": True,
                    "specialRequests": True,
                    "isActive": True,
                    "isBlocked": True,
                    "preferences": True,
                }}
                if registered_only_customers
                else {"include": include}
            )
            items = await model.find_many(
                where=where or None,
                take=limit,
                skip=offset,
                order=resource.get("order_by", {"createdAt": "desc"}),
                **query_options,
            )
            total = await model.count(where=where or None)
            product_images = (
                await _load_product_images(client, [item.id for item in items])
                if resource["model"] == "product"
                else []
            )
            return items, total, product_images

        try:
            items, total, product_images = _db(find_many)
            serialized_items = _serialize(items)
            if resource["model"] == "product":
                _add_product_image_urls(
                    serialized_items,
                    _serialize(product_images),
                )
            elif resource["model"] == "customer":
                for item in serialized_items:
                    _strip_customer_secrets(item)
            elif resource["model"] in {"order", "customcakerequest", "cateringbooking"}:
                for item in serialized_items:
                    customer = item.get("customer")
                    if isinstance(customer, dict):
                        _strip_customer_secrets(customer)
            elif resource["model"] == "conversation":
                for item in serialized_items:
                    customer = item.pop("customer", None)
                    branch = item.pop("branch", None)
                    if isinstance(branch, dict):
                        item["branchName"] = branch.get("name") or ""
                    if isinstance(customer, dict):
                        if not item.get("contact"):
                            item["contact"] = customer.get("phone") or ""
                        if not item.get("email"):
                            item["email"] = customer.get("email") or ""
            elif resource["model"] == "notification" and serialized_items:
                notif_ids = [str(item["id"]) for item in serialized_items if item.get("id")]
                role_read_map = _db(lambda c: _get_notification_role_read_map(c, notif_ids))
                caller_role = identity.get("role")
                for item in serialized_items:
                    nid = str(item.get("id") or "")
                    if nid in role_read_map:
                        owner_r, branch_r = role_read_map[nid]
                        item["isRead"] = bool(owner_r if caller_role == "super_admin" else branch_r)
            if resource["model"] == "portfolioimage":
                for item in serialized_items:
                    item["imageUrl"] = (
                        f"/portfolio-images/{item['id']}/image"
                        if item.get("imageData")
                        else item.get("imageUrl")
                    )
                    item.pop("imageData", None)
                    item.pop("contentType", None)
            if resource["model"] == "customcakerequest":
                for item in serialized_items:
                    for image in item.get("referenceImages", []):
                        image["imageUrl"] = (
                            f"/api/v1/admin/custom-cake-reference-images/{image['id']}/image"
                        )
                        image.pop("imageData", None)
            if resource["model"] == "supportticketattachment":
                for item in serialized_items:
                    has_file_data = bool(item.pop("fileData", None))
                    if has_file_data:
                        item["fileUrl"] = (
                            f"/api/v1/admin/support-attachments/{item['id']}/file"
                        )
            return jsonify({
                "items": serialized_items,
                "total": total,
                "offset": offset,
                "limit": limit,
            })
        except Exception:
            logger.exception("Could not list resource %s", resource_name)
            return _json_error("Could not load records", 500)

    if resource["model"] == "portfolioimage" and request.method == "POST":
        if request.content_length is not None and request.content_length > 3 * 1024 * 1024:
            return _json_error("Portfolio images must be no larger than 2 MB", 413)
        title = request.form.get("title", "").strip()
        alt_text = request.form.get("altText", "").strip()
        upload = request.files.get("image")
        if not title or len(title) > 100:
            return _json_error("Image title must be between 1 and 100 characters", 400)
        if len(alt_text) > 160:
            return _json_error("Image description must be no more than 160 characters", 400)
        if upload is None:
            return _json_error("Choose an image to upload", 400)
        content_type = upload.mimetype.lower()
        allowed_types = {"image/jpeg", "image/png", "image/gif", "image/webp"}
        if content_type not in allowed_types:
            return _json_error("Upload a JPEG, PNG, GIF, or WebP image", 400)
        image_bytes = upload.stream.read(2 * 1024 * 1024 + 1)
        if not image_bytes or len(image_bytes) > 2 * 1024 * 1024:
            return _json_error("Portfolio images must be no larger than 2 MB", 400)
        signature_matches = {
            "image/jpeg": image_bytes.startswith(b"\xff\xd8\xff"),
            "image/png": image_bytes.startswith(b"\x89PNG\r\n\x1a\n"),
            "image/gif": image_bytes.startswith((b"GIF87a", b"GIF89a")),
            "image/webp": image_bytes.startswith(b"RIFF") and image_bytes[8:12] == b"WEBP",
        }
        if not signature_matches[content_type]:
            return _json_error("The uploaded file does not match its image type", 400)

        async def create_portfolio_image(client: Prisma):
            latest = await client.portfolioimage.find_first(
                order={"sortOrder": "desc"}
            )
            next_sort_order = (latest.sortOrder + 1) if latest is not None else 0
            return await client.portfolioimage.create(data={
                "title": title,
                "altText": alt_text or title,
                "imageData": base64.b64encode(image_bytes).decode("ascii"),
                "contentType": content_type,
                "sortOrder": next_sort_order,
                "isActive": True,
            })

        try:
            record = _db(create_portfolio_image)
        except Exception:
            logger.exception("Could not save uploaded portfolio image")
            return _json_error("Could not save portfolio image", 500)
        item = _serialize(record)
        item["imageUrl"] = f"/portfolio-images/{item['id']}/image"
        item.pop("imageData", None)
        item.pop("contentType", None)
        return jsonify({"item": item}), 201

    data, error = _validated_data(resource, include_id=resource["id_type"] is str)
    if error:
        return error
    if resource["id_type"] is str and not data.get("id"):
        if resource["model"] == "notification":
            data["id"] = f"notif-{secrets.token_hex(6)}"
        elif resource["model"] == "inquiry":
            data["id"] = f"inq-{secrets.token_hex(6)}"
        elif resource["model"] == "staffshift":
            data["id"] = f"shift-{secrets.token_hex(6)}"
        else:
            return _json_error("id is required for this resource", 400)
    if identity["role"] == "admin" and "branchId" in resource["fields"]:
        data["branchId"] = identity.get("branchId")
    elif identity["role"] == "super_admin":
        selected_branch_id = _branch_id_for_identity(identity)
        if selected_branch_id is not None and "branchId" in resource["fields"]:
            data["branchId"] = selected_branch_id
    if request.method == "POST" and resource["model"] == "cateringbooking":
        branch_id = data.get("branchId")
        if not isinstance(branch_id, int) or isinstance(branch_id, bool):
            return _json_error("A branch is required for a catering booking", 400)

    if request.method == "POST" and resource["model"] == "branch":
        if "latitude" in data:
            _, lat_err = _parse_coord(data.get("latitude"), -90.0, 90.0, "latitude")
            if lat_err:
                return _json_error(lat_err, 400)
        if "longitude" in data:
            _, lng_err = _parse_coord(data.get("longitude"), -180.0, 180.0, "longitude")
            if lng_err:
                return _json_error(lng_err, 400)

    async def create(client: Prisma):
        branch_id = _branch_id_for_identity(identity)
        await _validate_branch_relations(client, resource["model"], data, branch_id)
        if resource["model"] == "cateringbooking" and identity["role"] == "admin":
            raise PermissionError("Package bookings are strictly for registered customer accounts on the Storefront.")
        if resource["model"] == "orderitem" and branch_id is not None:
            order_id = data.get("orderId")
            order = await client.order.find_first(
                where={"id": order_id, "branchId": branch_id}
            )
            if order is None:
                raise ValueError("Selected order is outside the accessible branch")
        branch_prod_control = data.pop("canControlProductionStatus", None) if resource["model"] == "branch" else None
        has_branch_lat = resource["model"] == "branch" and "latitude" in data
        has_branch_lng = resource["model"] == "branch" and "longitude" in data
        branch_lat = data.pop("latitude", None) if has_branch_lat else None
        branch_lng = data.pop("longitude", None) if has_branch_lng else None
        prepared_data = _prepare_model_data(
            resource["model"],
            data,
            creating=True,
        )
        created = await getattr(client, resource["model"]).create(data=prepared_data)
        if resource["model"] == "branch" and type(branch_prod_control) is bool:
            await _set_branch_production_control(client, created.id, branch_prod_control)
        if resource["model"] == "branch" and (has_branch_lat or has_branch_lng):
            plat, _ = _parse_coord(branch_lat, -90.0, 90.0, "latitude")
            plng, _ = _parse_coord(branch_lng, -180.0, 180.0, "longitude")
            await _set_branch_coordinates(
                client,
                created.id,
                plat,
                plng,
                update_lat=has_branch_lat,
                update_lng=has_branch_lng,
            )
        if resource["model"] == "notification":
            # Mark creator's own portal as read so branch stock requests don't self-notify
            await _ensure_notification_role_read_columns(client)
            is_owner_creator = identity.get("role") == "super_admin"
            await client.execute_raw(
                'UPDATE "Notification" SET "isReadByOwner" = $1, "isReadByBranch" = $2 WHERE "id" = $3',
                is_owner_creator,
                not is_owner_creator,
                str(created.id),
            )
        return created

    try:
        record = _db(create)
    except PermissionError as perm_err:
        return _json_error(str(perm_err), 403)
    except Exception:
        logger.exception("Could not create resource %s", resource_name)
        return _json_error("Could not create record; verify its fields and references", 400)
    serialized = _serialize(record)
    if resource["model"] == "branch":
        raw_body = request.get_json(silent=True) or {}
        serialized["canControlProductionStatus"] = bool(
            isinstance(raw_body, dict) and raw_body.get("canControlProductionStatus") is True
        )
        plat, _ = _parse_coord(raw_body.get("latitude") if isinstance(raw_body, dict) else None, -90.0, 90.0, "latitude")
        plng, _ = _parse_coord(raw_body.get("longitude") if isinstance(raw_body, dict) else None, -180.0, 180.0, "longitude")
        serialized["latitude"] = plat
        serialized["longitude"] = plng
    if resource["model"] == "customer":
        _strip_customer_secrets(serialized)
    return jsonify({"item": serialized}), 201


@api.route("/admin/<resource_name>/<record_id>", methods=["GET", "PATCH", "DELETE"])
def record(resource_name: str, record_id: str):
    resource = RESOURCES.get(resource_name)
    if resource is None:
        return _json_error("Unknown resource", 404)
    if request.method == "DELETE" and resource.get("delete_read_only"):
        return _json_error("Records in this collection cannot be deleted", 405)
    permission_error = _authorize_resource(
        resource, write=request.method in {"PATCH", "DELETE"}
    )
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    try:
        parsed_id = resource["id_type"](record_id)
    except (TypeError, ValueError):
        return _json_error("Invalid record id", 400)

    async def operation(client: Prisma):
        model = getattr(client, resource["model"])
        where: dict[str, Any] = {"id": parsed_id}
        identity = _current_identity()
        branch_id = _branch_id_for_identity(identity)
        where.update(_branch_filter_for_model(resource["model"], branch_id))
        if branch_id is not None and not _branch_filter_for_model(
            resource["model"], branch_id
        ) and identity["role"] == "admin":
            return None
        if request.method == "GET":
            item = await model.find_first(
                where=where,
                include=(
                    {
                        "paymentAttempts": True,
                        "customer": True,
                        "items": {"include": {"product": True, "customCakeRequest": True}},
                    }
                    if resource["model"] == "order"
                    else {"product": True}
                    if resource["model"] in {"branchinventory", "inventorylot"}
                    else None
                ),
            )
            if item is None:
                return None
            serialized = _serialize(item)
            if resource["model"] == "product":
                product_images = await _load_product_images(client, [item.id])
                _add_product_image_urls(
                    [serialized],
                    _serialize(product_images),
                )
            elif resource["model"] == "customer":
                _strip_customer_secrets(serialized)
            elif resource["model"] in {"order", "customcakerequest"}:
                customer = serialized.get("customer")
                if isinstance(customer, dict):
                    _strip_customer_secrets(customer)
            if resource["model"] == "portfolioimage":
                serialized["imageUrl"] = (
                    f"/portfolio-images/{serialized['id']}/image"
                    if serialized.get("imageData")
                    else serialized.get("imageUrl")
                )
                serialized.pop("imageData", None)
                serialized.pop("contentType", None)
            elif resource["model"] == "supportticketattachment":
                has_file_data = bool(serialized.pop("fileData", None))
                if has_file_data:
                    serialized["fileUrl"] = (
                        f"/api/v1/admin/support-attachments/{serialized['id']}/file"
                    )
            return {"item": serialized}
        if request.method == "DELETE":
            item = await model.find_first(where=where)
            if item is None:
                return None
            if resource["model"] == "inventorylot":
                async with client.tx() as transaction:
                    lot = await transaction.inventorylot.find_first(where=where)
                    if lot is None:
                        return None
                    if lot.productId is None:
                        return _json_error(
                            "This inventory lot has no linked product and cannot change branch totals",
                            409,
                        )
                    stock = await transaction.branchinventory.find_first(
                        where={"branchId": lot.branchId, "productId": lot.productId}
                    )
                    if stock is None or stock.quantity < lot.quantity:
                        return _json_error(
                            "Inventory totals are inconsistent; the lot cannot be deleted",
                            409,
                        )
                    await transaction.branchinventory.update(
                        where={"id": stock.id},
                        data={"quantity": stock.quantity - lot.quantity},
                    )
                    await transaction.inventorylot.delete(where={"id": parsed_id})
                    await _write_audit_log(
                        transaction,
                        identity,
                        "inventory_lot_deleted",
                        "InventoryLot",
                        str(lot.id),
                        lot.branchId,
                        {"productId": lot.productId, "quantity": lot.quantity},
                    )
                return {"deleted": True}
            await model.delete(where={"id": parsed_id})
            return {"deleted": True}
        product = None
        if identity["role"] == "admin" and resource["model"] == "product":
            product = await model.find_first(where=where)
            if product is None:
                return None
        data, validation_error = _validated_data(resource)
        if validation_error:
            return validation_error
        if (
            identity["role"] == "admin"
            and resource["model"] == "order"
            and bool(set(data) & {"status", "productionStatus"})
        ):
            return _json_error(
                "Only owner administrators can update order status",
                403,
            )
        if (
            identity["role"] == "admin"
            and resource["model"] == "cateringbooking"
            and bool(set(data) & {
                "status", "bookingStatus", "confirmedPrice", "total",
                "priceStatus", "paymentStatus", "paymentMethod", "deposit",
            })
        ):
            return _json_error(
                "Only owner administrators can update booking pricing or payment status",
                403,
            )
        if identity["role"] == "admin" and resource["model"] == "customer":
            editable_fields = {
                "name", "phone", "birthday", "address", "city", "postalCode",
                "preferredContactMethod", "specialRequests", "preferences",
            }
            if not data or set(data) - editable_fields:
                return _json_error(
                    "Branch administrators may only update customer contact details and preferences",
                    403,
                )
        if identity["role"] == "admin" and resource["model"] == "product":
            if set(data) != {"subCategory"}:
                return _json_error("Branch administrators may only update product subcategories", 403)
            subcategory = data["subCategory"]
            if subcategory is not None:
                category = str(product.category or "").strip().lower()
                menu_category = CUSTOMER_MENU_CATEGORY_ALIASES.get(category, category)
                if (
                    not isinstance(subcategory, str)
                    or subcategory not in CUSTOMER_MENU_SUBCATEGORIES.get(menu_category, set())
                ):
                    return _json_error("Choose a subcategory offered by the customer menu", 400)
        if identity["role"] == "admin" and "branchId" in resource["fields"]:
            data["branchId"] = identity["branchId"]
        elif identity["role"] == "super_admin" and branch_id is not None and "branchId" in resource["fields"]:
            data["branchId"] = branch_id
        if resource["model"] == "inventorylot":
            allowed_fields = {
                "branchId", "batchCode", "quantity", "minStock", "unit",
                "receivedAt", "expiresAt", "unitPrice",
            }
            if set(data) - allowed_fields:
                return _json_error(
                    "Inventory lot product and branch assignments cannot be changed here",
                    400,
                )
            for field in ("quantity", "minStock"):
                if field in data and (
                    not isinstance(data[field], int)
                    or isinstance(data[field], bool)
                    or data[field] < 0
                    or data[field] > 100000
                ):
                    return _json_error(
                        f"{field} must be a non-negative whole number no greater than 100000",
                        400,
                    )
            for field in ("batchCode", "unit"):
                if field in data and (
                    not isinstance(data[field], str)
                    or not data[field].strip()
                    or len(data[field].strip()) > (80 if field == "batchCode" else 40)
                ):
                    return _json_error(f"{field} is invalid", 400)
            if "unitPrice" in data:
                try:
                    unit_price = Decimal(str(data["unitPrice"]))
                except (InvalidOperation, TypeError, ValueError):
                    return _json_error("unitPrice must be a valid amount", 400)
                if not unit_price.is_finite() or not Decimal("0") <= unit_price <= Decimal("1000000"):
                    return _json_error("unitPrice must be between 0 and 1000000", 400)
            prepared_data = _prepare_model_data(
                resource["model"],
                data,
                creating=False,
            )
            prepared_data.pop("branchId", None)
            async with client.tx() as transaction:
                lot = await transaction.inventorylot.find_first(where=where)
                if lot is None:
                    return None
                if lot.productId is None:
                    return _json_error(
                        "This inventory lot has no linked product and cannot change branch totals",
                        409,
                    )
                stock = await transaction.branchinventory.find_first(
                    where={"branchId": lot.branchId, "productId": lot.productId}
                )
                if stock is None:
                    return _json_error(
                        "Branch inventory totals are missing for this lot",
                        409,
                    )
                next_quantity = int(data.get("quantity", lot.quantity))
                quantity_delta = next_quantity - lot.quantity
                if stock.quantity + quantity_delta < 0:
                    return _json_error(
                        "The lot quantity exceeds the available branch inventory total",
                        409,
                    )
                updated_lot = await transaction.inventorylot.update(
                    where={"id": lot.id},
                    data=prepared_data,
                )
                stock_changes: dict[str, Any] = {}
                if quantity_delta:
                    stock_changes["quantity"] = stock.quantity + quantity_delta
                if "minStock" in data:
                    stock_changes["lowStockThreshold"] = data["minStock"]
                if stock_changes:
                    await transaction.branchinventory.update(
                        where={"id": stock.id},
                        data=stock_changes,
                    )
                await _write_audit_log(
                    transaction,
                    identity,
                    "inventory_lot_updated",
                    "InventoryLot",
                    str(lot.id),
                    lot.branchId,
                    {
                        "quantityChange": quantity_delta,
                        "updatedFields": sorted(data.keys() - {"branchId"}),
                    },
                )
            return {"item": _serialize(updated_lot)}
        await _validate_branch_relations(client, resource["model"], data, branch_id)
        if resource["model"] == "orderitem" and branch_id is not None and "orderId" in data:
            order = await client.order.find_first(
                where={"id": data["orderId"], "branchId": branch_id}
            )
            if order is None:
                raise ValueError("Selected order is outside the accessible branch")
        branch_extra_prod = data.pop("canControlProductionStatus", None) if resource["model"] == "branch" else None
        has_branch_lat_upd = resource["model"] == "branch" and "latitude" in data
        has_branch_lng_upd = resource["model"] == "branch" and "longitude" in data
        branch_lat_upd = data.pop("latitude", None) if has_branch_lat_upd else None
        branch_lng_upd = data.pop("longitude", None) if has_branch_lng_upd else None
        notif_is_read_upd = data.pop("isRead", None) if (resource["model"] == "notification" and "isRead" in data) else None
        prepared_data = _prepare_model_data(
            resource["model"],
            data,
            creating=False,
        )
        if resource["model"] == "customcakerequest" and "productionStage" in data:
            async with client.tx() as transaction:
                existing_cake_request = await transaction.customcakerequest.find_first(where=where)
                if existing_cake_request is None:
                    return None
                cake_request = await transaction.customcakerequest.update(
                    where={"id": existing_cake_request.id},
                    data=prepared_data,
                )
                if data["productionStage"] == "ready":
                    linked_items = await transaction.orderitem.find_many(
                        where={"customCakeRequestId": cake_request.id},
                        include={"order": True},
                    )
                    for linked_item in linked_items:
                        if linked_item.order and linked_item.order.status not in {"completed", "cancelled"}:
                            await transaction.order.update(
                                where={"id": linked_item.orderId},
                                data={"status": "ready"},
                            )
            return {"item": _serialize(cake_request)}
        existing_record = await model.find_first(where=where)
        if existing_record is None:
            return None
        item = (
            await model.update(where={"id": parsed_id}, data=prepared_data)
            if prepared_data
            else existing_record
        )
        if resource["model"] == "branch":
            if type(branch_extra_prod) is bool:
                await _set_branch_production_control(client, int(parsed_id), branch_extra_prod)
            if has_branch_lat_upd or has_branch_lng_upd:
                plat, _ = _parse_coord(branch_lat_upd, -90.0, 90.0, "latitude")
                plng, _ = _parse_coord(branch_lng_upd, -180.0, 180.0, "longitude")
                await _set_branch_coordinates(
                    client, int(parsed_id), plat, plng,
                    update_lat=has_branch_lat_upd, update_lng=has_branch_lng_upd,
                )
        if resource["model"] == "notification" and notif_is_read_upd is not None:
            await _set_notification_role_read(client, str(parsed_id), str(identity.get("role") or ""), bool(notif_is_read_upd))
        if resource["model"] == "product" and "basePrice" in prepared_data:
            await client.branchinventory.update_many(
                where={"productId": int(parsed_id)},
                data={"price": prepared_data["basePrice"]},
            )
        serialized = _serialize(item)
        if resource["model"] == "notification" and notif_is_read_upd is not None:
            serialized["isRead"] = bool(notif_is_read_upd)
        email_sent = None
        if resource["model"] == "cateringbooking" and (
            "confirmedPrice" in data or str(data.get("priceStatus") or "").lower() == "confirmed"
        ):
            email_sent = _send_quote_confirmation_email(
                serialized.get("email"),
                serialized.get("clientName"),
                str(serialized.get("bookingNumber") or serialized.get("id") or parsed_id),
                str(serialized.get("packageTitle") or serialized.get("eventType") or "Event Package"),
                serialized.get("confirmedPrice") if serialized.get("confirmedPrice") is not None else serialized.get("total"),
                requested_date=str(serialized.get("eventDate") or "")[:10],
                requested_time=str(serialized.get("eventTime") or ""),
                fulfillment=str(serialized.get("fulfillmentMethod") or ""),
                is_package=True,
            )
        if resource["model"] == "customer":
            _strip_customer_secrets(serialized)
        if email_sent is not None:
            return {"item": serialized, "emailSent": email_sent}
        return {"item": serialized}

    try:
        result = _db(operation)
    except Exception:
        logger.exception("Could not access resource %s record %s", resource_name, record_id)
        return _json_error("Could not access record; verify its fields and references", 400)
    if result is None:
        return _json_error("Record not found", 404)
    if isinstance(result, tuple):
        return result
    return jsonify(result)


ORDER_PRODUCTION_STATUS_MAP = {
    "Pending": "pending",
    "Preparing": "processing",
    "Baking": "processing",
    "Decorating": "processing",
    "Ready": "ready",
    "Completed": "completed",
    "Cancelled": "cancelled",
}

BOOKING_STATUS_MAP = {
    "Booking Requested": "pending",
    "Preparing": "processing",
    "Baking": "processing",
    "Decorating": "processing",
    "Ready": "ready",
    "Confirmed": "confirmed",
    "Completed": "completed",
    "Cancelled": "cancelled",
}


def _sync_order_status_fields(data: dict[str, Any]) -> dict[str, Any]:
    updated = dict(data)
    if "productionStatus" in updated and "status" not in updated:
        mapped = ORDER_PRODUCTION_STATUS_MAP.get(updated["productionStatus"])
        if mapped:
            updated["status"] = mapped
    return updated


@api.get("/admin/orders-and-bookings")
def list_orders_and_bookings():
    order_permission_error = _authorize_resource(RESOURCES["orders"], write=False)
    if order_permission_error:
        return order_permission_error
    identity = _current_identity()
    is_super_admin = identity["role"] == "super_admin"
    branch_id = _branch_id_for_identity(identity)
    requested_branch = request.args.get("branchId")
    if requested_branch:
        try:
            requested_branch_id = int(requested_branch)
        except ValueError:
            return _json_error("branchId must be an integer", 400)
        if identity["role"] == "admin" and requested_branch_id != identity["branchId"]:
            return _json_error("You can only access your assigned branch", 403)
        branch_id = requested_branch_id

    where_branch = {"branchId": branch_id} if branch_id is not None else None

    async def load_all(client: Prisma):
        orders = await client.order.find_many(
            where=where_branch,
            order={"createdAt": "desc"},
            take=250,
            include={
                "customer": True,
                "branch": True,
                "paymentAttempts": True,
                "items": {
                    "include": {
                        "product": True,
                        "customCakeRequest": {"include": {"referenceImages": True}},
                    }
                },
            },
        )
        bookings = await client.cateringbooking.find_many(
            where=where_branch,
            order={"createdAt": "desc"},
            take=250,
            include={
                "customer": True,
                "branch": True,
            },
        )
        branch_can_control = (
            True
            if is_super_admin
            else await _branch_can_control_production(client, branch_id)
        )
        return orders, bookings, branch_can_control

    try:
        orders, bookings, branch_can_control = _db(load_all)
    except Exception:
        logger.exception("Could not load orders and bookings")
        return _json_error("Could not load orders and bookings", 500)

    serialized_orders = _serialize(orders)
    for item in serialized_orders:
        if isinstance(item.get("customer"), dict):
            _strip_customer_secrets(item["customer"])
        for order_item in item.get("items", []):
            cake_req = order_item.get("customCakeRequest")
            if isinstance(cake_req, dict):
                for img in cake_req.get("referenceImages", []):
                    img["imageUrl"] = (
                        f"/api/v1/admin/custom-cake-reference-images/{img['id']}/image"
                    )
                    img.pop("imageData", None)

    serialized_bookings = _serialize(bookings)
    for booking in serialized_bookings:
        if isinstance(booking.get("customer"), dict):
            _strip_customer_secrets(booking["customer"])

    today = date.today().isoformat()
    orders_in_progress = sum(
        1 for o in serialized_orders
        if str(o.get("status", "")).lower() in {"pending", "confirmed", "processing"}
    )
    ready_for_handover = sum(
        1 for o in serialized_orders
        if str(o.get("status", "")).lower() == "ready"
        or str(o.get("productionStatus", "")).lower() == "ready"
    )
    completed_today = sum(
        1 for o in serialized_orders
        if (
            str(o.get("status", "")).lower() == "completed"
            or str(o.get("productionStatus", "")).lower() == "completed"
        )
        and str(o.get("updatedAt") or o.get("createdAt") or "").startswith(today)
    )
    pending_bookings = sum(
        1 for b in serialized_bookings
        if str(b.get("bookingStatus") or "").lower() not in {"completed", "cancelled"}
    )

    return jsonify({
        "orders": serialized_orders,
        "bookings": serialized_bookings,
        "kpis": {
            "ordersInProgress": orders_in_progress,
            "readyForHandover": ready_for_handover,
            "completedToday": completed_today,
            "totalOrders": len(serialized_orders),
            "totalBookings": len(serialized_bookings),
            "pendingBookings": pending_bookings,
        },
        "permissions": {
            "role": identity["role"],
            "canControlProductionStatus": bool(branch_can_control),
            "canUpdateOrderStatus": bool(branch_can_control),
            "canUpdateBookingStatus": bool(branch_can_control),
            "canConfirmPrice": is_super_admin,
        },
    })


@api.patch("/admin/orders/<int:order_id>/status")
def update_owner_order_status(order_id: int):
    auth_error = _authorize_resource(RESOURCES["orders"], write=True)
    if auth_error:
        return auth_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    identity = _current_identity()
    is_super_admin = identity["role"] == "super_admin"
    if not is_super_admin and identity["role"] != "admin":
        return _json_error("You do not have permission to update order status", 403)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)

    production_status = data.get("productionStatus")
    status = data.get("status")
    if production_status is None and status is None:
        return _json_error("productionStatus or status is required", 400)
    if production_status is not None and production_status not in ORDER_PRODUCTION_STATUS_MAP:
        return _json_error("Invalid productionStatus value", 400)
    if status is not None and status not in {
        "pending", "confirmed", "processing", "ready", "completed", "cancelled"
    }:
        return _json_error("Invalid status value", 400)

    update_payload: dict[str, Any] = {"updatedBy": identity.get("email")}
    if production_status is not None:
        update_payload["productionStatus"] = production_status
        update_payload["status"] = status or ORDER_PRODUCTION_STATUS_MAP[production_status]
    elif status is not None:
        update_payload["status"] = status

    async def apply_update(client: Prisma):
        if not is_super_admin:
            admin_branch_id = identity.get("branchId")
            allowed = await _branch_can_control_production(client, admin_branch_id)
            if not allowed:
                raise PermissionError("This branch is not permitted to update production status")
        existing = await client.order.find_unique(
            where={"id": order_id},
            include={"items": True},
        )
        if existing is None:
            return None
        if not is_super_admin and existing.branchId != identity.get("branchId"):
            raise PermissionError("You can only update orders assigned to your branch")
        prev_status = str(existing.status or "").strip().lower()
        new_status = str(update_payload.get("status") or prev_status).strip().lower()
        async with client.tx() as transaction:
            updated = await transaction.order.update(
                where={"id": order_id},
                data=update_payload,
                include={
                    "customer": True,
                    "branch": True,
                    "items": {
                        "include": {
                            "product": True,
                            "customCakeRequest": {"include": {"referenceImages": True}},
                        }
                    },
                },
            )
            if prev_status != "cancelled" and new_status == "cancelled":
                for it in (existing.items or []):
                    if it.productId and existing.branchId and it.quantity > 0:
                        await transaction.branchinventory.update_many(
                            where={"branchId": existing.branchId, "productId": it.productId},
                            data={"quantity": {"increment": int(it.quantity)}},
                        )
                if existing.customerId:
                    cust = await transaction.customer.find_unique(where={"id": existing.customerId})
                    if cust is not None:
                        next_count = max(0, int(cust.orderCount or 0) - 1)
                        next_spent = max(
                            Decimal("0.00"),
                            Decimal(str(cust.totalSpent or 0)) - Decimal(str(existing.totalAmount or 0)),
                        )
                        await transaction.customer.update(
                            where={"id": existing.customerId},
                            data={"orderCount": next_count, "totalSpent": next_spent},
                        )
            await _write_audit_log(
                transaction,
                identity,
                "order_status_updated",
                "Order",
                str(order_id),
                updated.branchId,
                update_payload,
            )
        return updated, (
            prev_status != "ready"
            and str(existing.productionStatus or "").strip().lower() != "ready"
            and (
                new_status == "ready"
                or str(update_payload.get("productionStatus") or "").strip().lower() == "ready"
            )
        )

    try:
        result = _db(apply_update)
    except PermissionError as perm_err:
        return _json_error(str(perm_err), 403)
    except Exception:
        logger.exception("Could not update order %s status", order_id)
        return _json_error("Could not update order status", 500)
    if result is None:
        return _json_error("Order not found", 404)
    updated_order, became_ready = result
    serialized = _serialize(updated_order)
    if isinstance(serialized.get("customer"), dict):
        _strip_customer_secrets(serialized["customer"])
    ready_email_sent = False
    if became_ready:
        cust = serialized.get("customer") if isinstance(serialized.get("customer"), dict) else {}
        item_names = [
            (it.get("product") or {}).get("name")
            or ((it.get("customCakeRequest") or {}).get("occasion") and f"Custom Cake ({it['customCakeRequest']['occasion']})")
            or "Custom Cake Order"
            for it in (serialized.get("items") or [])
        ]
        ready_email_sent = _send_order_ready_email(
            cust.get("email"),
            cust.get("name"),
            str(serialized.get("orderNumber") or f"ORD-{order_id}"),
            ", ".join(item_names) or str(serialized.get("orderType") or "Cake Order"),
            branch_name=str((serialized.get("branch") or {}).get("name") or ""),
            fulfillment="Pickup" if serialized.get("isPickup") else "Delivery",
            requested_date=str(serialized.get("deliveryDate") or "")[:10],
            requested_time=str(serialized.get("deliveryTime") or ""),
            is_package=False,
        )
    return jsonify({"item": serialized, "readyEmailSent": ready_email_sent})


def _send_order_ready_email(
    recipient_email: str | None,
    customer_name: str | None,
    ref_number: str,
    item_label: str,
    *,
    branch_name: str = "",
    fulfillment: str = "",
    requested_date: str = "",
    requested_time: str = "",
    is_package: bool = False,
) -> bool:
    email = str(recipient_email or "").strip()
    if not email or "@" not in email:
        return False
    kind_label = "Package Booking" if is_package else "Cake Order"
    greeting_name = str(customer_name or "Valued Customer").strip() or "Valued Customer"
    is_pickup = "pickup" in str(fulfillment or "").lower()
    handover_text = (
        f"ready for pickup{f' at {branch_name}' if branch_name else ''}!"
        if is_pickup
        else "ready for delivery / handover!"
    )
    schedule_parts = [p for p in [requested_date, requested_time] if p]
    schedule_line = f"\nScheduled For: {' · '.join(schedule_parts)}" if schedule_parts else ""
    branch_line = f"\nBranch: {branch_name}" if branch_name else ""
    fulfillment_line = f"\nFulfillment: {fulfillment}" if fulfillment else ""
    subject = f"Angeliz Cakes — Your {kind_label} ({ref_number}) is Ready!"
    body = (
        f"Hi {greeting_name},\n\n"
        f"Good news! Your {kind_label.lower()} from Angeliz Cakes is now {handover_text}\n\n"
        f"Booking Reference: {ref_number}\n"
        f"Item / Package: {item_label}"
        f"{branch_line}"
        f"{fulfillment_line}"
        f"{schedule_line}\n\n"
        "You can view your booking details anytime in your Angeliz Cakes Profile.\n\n"
        "Thank you for celebrating with Angeliz Cakes!\n"
        "— Angeliz Cakes Team"
    )
    try:
        send_email_message(recipient=email, subject=subject, body=body)
        return True
    except (EmailConfigurationError, EmailDeliveryError) as err:
        logger.warning("Order ready email skipped for %s (%s): %s", ref_number, email, err)
        return False
    except Exception:
        logger.exception("Unexpected error sending order ready email for %s", ref_number)
        return False


def _send_quote_confirmation_email(
    recipient_email: str | None,
    customer_name: str | None,
    ref_number: str,
    item_label: str,
    confirmed_amount: Any,
    *,
    requested_date: str = "",
    requested_time: str = "",
    fulfillment: str = "",
    is_package: bool = False,
) -> bool:
    email = str(recipient_email or "").strip()
    if not email or "@" not in email:
        return False
    try:
        amt_num = float(confirmed_amount or 0)
        amt_text = f"PHP {amt_num:,.2f}"
    except (TypeError, ValueError):
        amt_text = str(confirmed_amount or "")
    kind_label = "Package Booking" if is_package else "Cake Order"
    greeting_name = str(customer_name or "Valued Customer").strip() or "Valued Customer"
    schedule_parts = [p for p in [requested_date, requested_time] if p]
    schedule_line = f"\nRequested Schedule: {' · '.join(schedule_parts)}" if schedule_parts else ""
    fulfillment_line = f"\nFulfillment: {fulfillment}" if fulfillment else ""
    subject = f"Angeliz Cakes — Your {kind_label} ({ref_number}) Quote is Confirmed!"
    body = (
        f"Hi {greeting_name},\n\n"
        f"Great news! Your {kind_label.lower()} with Angeliz Cakes has been reviewed and confirmed by our bakery.\n\n"
        f"Booking Reference: {ref_number}\n"
        f"Item / Package: {item_label}\n"
        f"Confirmed Final Price: {amt_text}"
        f"{schedule_line}"
        f"{fulfillment_line}\n\n"
        "Next Step:\n"
        "Please sign in to your Angeliz Cakes account, open your Profile -> Active Orders, and click 'Pay now' to choose your preferred payment method and complete your payment.\n\n"
        "Thank you for choosing Angeliz Cakes!\n"
        "— Angeliz Cakes Team"
    )
    try:
        send_email_message(recipient=email, subject=subject, body=body)
        return True
    except (EmailConfigurationError, EmailDeliveryError) as err:
        logger.warning("Quote confirmation email skipped for %s (%s): %s", ref_number, email, err)
        return False
    except Exception:
        logger.exception("Unexpected error sending quote confirmation email for %s", ref_number)
        return False


@api.patch("/admin/orders/<int:order_id>/confirm")
def confirm_owner_order_quote(order_id: int):
    auth_error = _authorize_resource(RESOURCES["orders"], write=True)
    if auth_error:
        return auth_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    identity = _current_identity()
    if identity["role"] != "super_admin":
        return _json_error("Only owner administrators can confirm order quotes", 403)

    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    raw_amount = data.get("totalAmount") if "totalAmount" in data else data.get("confirmedAmount")
    confirmed_amount = None
    if raw_amount not in (None, ""):
        try:
            confirmed_amount = Decimal(str(raw_amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        except (TypeError, ValueError, InvalidOperation):
            return _json_error("Confirmed amount must be a valid number", 400)
        if not confirmed_amount.is_finite() or confirmed_amount <= 0:
            return _json_error("Confirmed amount must be greater than zero", 400)

    async def apply_confirm(client: Prisma):
        existing = await client.order.find_unique(where={"id": order_id})
        if existing is None:
            return None
        if str(existing.status or "").lower() == "cancelled":
            raise ValueError("Cancelled orders cannot be confirmed")
        next_status = existing.status if str(existing.status or "").lower() in {"processing", "ready", "completed"} else "confirmed"
        update_data: dict[str, Any] = {
            "status": next_status,
            "updatedBy": identity.get("email"),
        }
        if confirmed_amount is not None:
            update_data["totalAmount"] = confirmed_amount
        async with client.tx() as transaction:
            updated = await transaction.order.update(
                where={"id": order_id},
                data=update_data,
                include={
                    "customer": True,
                    "branch": True,
                    "items": {
                        "include": {
                            "product": True,
                            "customCakeRequest": {"include": {"referenceImages": True}},
                        }
                    },
                },
            )
            await _write_audit_log(
                transaction,
                identity,
                "order_quote_confirmed",
                "Order",
                str(order_id),
                updated.branchId,
                {
                    "status": next_status,
                    "totalAmount": str(updated.totalAmount),
                },
            )
        return updated

    try:
        updated_order = _db(apply_confirm)
    except ValueError as err:
        return _json_error(str(err), 409)
    except Exception:
        logger.exception("Could not confirm order %s", order_id)
        return _json_error("Could not confirm order", 500)
    if updated_order is None:
        return _json_error("Order not found", 404)
    serialized = _serialize(updated_order)
    if isinstance(serialized.get("customer"), dict):
        _strip_customer_secrets(serialized["customer"])
    cust_email = (serialized.get("customer") or {}).get("email") if isinstance(serialized.get("customer"), dict) else None
    cust_name = (serialized.get("customer") or {}).get("name") if isinstance(serialized.get("customer"), dict) else None
    item_names = [
        (it.get("product") or {}).get("name")
        or ((it.get("customCakeRequest") or {}).get("occasion") and f"Custom Cake ({it['customCakeRequest']['occasion']})")
        or "Custom Cake Order"
        for it in (serialized.get("items") or [])
    ]
    email_sent = _send_quote_confirmation_email(
        cust_email,
        cust_name,
        str(serialized.get("orderNumber") or f"ORD-{order_id}"),
        ", ".join(item_names) or str(serialized.get("orderType") or "Cake Order"),
        serialized.get("totalAmount"),
        requested_date=str(serialized.get("deliveryDate") or "")[:10],
        requested_time=str(serialized.get("deliveryTime") or ""),
        fulfillment="Pickup" if serialized.get("isPickup") else "Delivery",
        is_package=False,
    )
    return jsonify({"item": serialized, "emailSent": email_sent})


@api.patch("/admin/bookings/<booking_id>/status")
def update_owner_booking_status(booking_id: str):
    auth_error = _authorize_resource(RESOURCES["catering-bookings"], write=True)
    if auth_error:
        return auth_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    identity = _current_identity()
    is_super_admin = identity["role"] == "super_admin"
    if not is_super_admin and identity["role"] != "admin":
        return _json_error("You do not have permission to update booking status", 403)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)

    booking_status = data.get("bookingStatus")
    status = data.get("status")
    confirmed_price = data.get("confirmedPrice")
    price_status = data.get("priceStatus")

    if not is_super_admin and (confirmed_price is not None or price_status is not None):
        return _json_error("Only owner administrators can confirm booking prices", 403)

    if booking_status is None and status is None and confirmed_price is None:
        return _json_error("bookingStatus or status is required", 400)
    if booking_status is not None and booking_status not in BOOKING_STATUS_MAP:
        return _json_error("Invalid bookingStatus value", 400)
    if status is not None and status not in {
        "pending", "confirmed", "processing", "ready", "completed", "cancelled"
    }:
        return _json_error("Invalid status value", 400)

    update_payload: dict[str, Any] = {"updatedBy": identity.get("email")}
    if booking_status is not None:
        update_payload["bookingStatus"] = booking_status
        update_payload["status"] = status or BOOKING_STATUS_MAP[booking_status]
    elif status is not None:
        update_payload["status"] = status
    if confirmed_price is not None and confirmed_price != "":
        try:
            price_dec = Decimal(str(confirmed_price)).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            if not price_dec.is_finite() or price_dec < 0:
                raise ValueError
            update_payload["confirmedPrice"] = price_dec
            update_payload["priceStatus"] = price_status or "confirmed"
        except (InvalidOperation, TypeError, ValueError):
            return _json_error("confirmedPrice must be a valid non-negative amount", 400)

    async def apply_update(client: Prisma):
        if not is_super_admin:
            admin_branch_id = identity.get("branchId")
            allowed = await _branch_can_control_production(client, admin_branch_id)
            if not allowed:
                raise PermissionError("This branch is not permitted to update booking production status")
        existing = await client.cateringbooking.find_unique(where={"id": booking_id})
        if existing is None:
            return None
        if not is_super_admin and existing.branchId != identity.get("branchId"):
            raise PermissionError("You can only update bookings assigned to your branch")
        prev_status = str(existing.status or "").strip().lower()
        prev_bstatus = str(existing.bookingStatus or "").strip().lower()
        async with client.tx() as transaction:
            updated = await transaction.cateringbooking.update(
                where={"id": booking_id},
                data=update_payload,
                include={"customer": True, "branch": True},
            )
            await _write_audit_log(
                transaction,
                identity,
                "booking_status_updated",
                "CateringBooking",
                booking_id,
                updated.branchId,
                {k: str(v) if isinstance(v, Decimal) else v for k, v in update_payload.items()},
            )
        became_ready = (
            prev_status != "ready"
            and prev_bstatus != "ready"
            and (
                str(update_payload.get("status") or "").strip().lower() == "ready"
                or str(update_payload.get("bookingStatus") or "").strip().lower() == "ready"
            )
        )
        return updated, became_ready

    try:
        result = _db(apply_update)
    except PermissionError as perm_err:
        return _json_error(str(perm_err), 403)
    except Exception:
        logger.exception("Could not update booking %s status", booking_id)
        return _json_error("Could not update booking status", 500)
    if result is None:
        return _json_error("Booking not found", 404)
    updated_booking, became_ready = result
    serialized = _serialize(updated_booking)
    if isinstance(serialized.get("customer"), dict):
        _strip_customer_secrets(serialized["customer"])
    ready_email_sent = False
    if became_ready:
        cust = serialized.get("customer") if isinstance(serialized.get("customer"), dict) else {}
        ready_email_sent = _send_order_ready_email(
            serialized.get("email") or cust.get("email"),
            serialized.get("clientName") or cust.get("name"),
            str(serialized.get("bookingNumber") or serialized.get("id") or booking_id),
            str(serialized.get("packageTitle") or serialized.get("eventType") or "Event Package"),
            branch_name=str((serialized.get("branch") or {}).get("name") or ""),
            fulfillment=str(serialized.get("fulfillmentMethod") or ""),
            requested_date=str(serialized.get("eventDate") or "")[:10],
            requested_time=str(serialized.get("eventTime") or ""),
            is_package=True,
        )
    return jsonify({"item": serialized, "readyEmailSent": ready_email_sent})


DEFAULT_STOREFRONT_PACKAGES: list[dict[str, Any]] = [
    {
        "id": "sakura-grazing-table",
        "category": "grazing",
        "categoryLabel": "Grazing Tables",
        "title": "Sakura Grazing Table",
        "description": "A beautiful grazing spread with assorted cheeses and fruits.",
        "imageUrl": "catering.jpg",
        "pax": "20-30",
        "price": Decimal("8500.00"),
        "bookingOnly": True,
        "allowQuantityChanges": True,
        "itemIds": None,
        "includes": [
            {"quantity": "1 set", "name": "Assorted Cheeses"},
            {"quantity": "2 platters", "name": "Fresh Fruits"},
        ],
        "priceOptions": [{"label": "20-30 pax", "value": 8500}],
        "sortOrder": 1,
        "isActive": True,
    },
    {
        "id": "teal-celebration-table",
        "category": "grazing",
        "categoryLabel": "Grazing Tables",
        "title": "Teal Celebration Table",
        "description": "Perfect for larger celebrations.",
        "imageUrl": "catering.jpg",
        "pax": "30-50",
        "price": Decimal("12000.00"),
        "bookingOnly": True,
        "allowQuantityChanges": True,
        "itemIds": None,
        "includes": [{"quantity": "1", "name": "Premium Charcuterie Board"}],
        "priceOptions": [{"label": "30-50 pax", "value": 12000}],
        "sortOrder": 2,
        "isActive": True,
    },
    {
        "id": "sweet-sakura-buffet",
        "category": "pastry",
        "categoryLabel": "Pastry Buffets",
        "title": "Sweet Sakura Buffet",
        "description": "Assorted pastries and sweets.",
        "imageUrl": "pastry-selection.jpg",
        "pax": "30-50",
        "price": Decimal("9800.00"),
        "bookingOnly": True,
        "allowQuantityChanges": True,
        "itemIds": None,
        "includes": [
            {"quantity": "50 pcs", "name": "Cupcakes"},
            {"quantity": "50 pcs", "name": "Cookies"},
        ],
        "priceOptions": [{"label": "30-50 pax", "value": 9800}],
        "sortOrder": 3,
        "isActive": True,
    },
    {
        "id": "powder-blue-dessert-bar",
        "category": "pastry",
        "categoryLabel": "Pastry Buffets",
        "title": "Powder Blue Dessert Bar",
        "description": "Elegant dessert spread.",
        "imageUrl": "pastry-selection.jpg",
        "pax": "50-80",
        "price": Decimal("15500.00"),
        "bookingOnly": True,
        "allowQuantityChanges": True,
        "itemIds": None,
        "includes": [{"quantity": "1 setup", "name": "Curated Dessert Bar Spread"}],
        "priceOptions": [{"label": "50-80 pax", "value": 15500}],
        "sortOrder": 4,
        "isActive": True,
    },
    {
        "id": "sakura-birthday-set",
        "category": "party",
        "categoryLabel": "Party Packages",
        "title": "Sakura Birthday Set",
        "description": "Complete birthday setup.",
        "imageUrl": "cakes.jpg",
        "pax": "30",
        "price": Decimal("5200.00"),
        "bookingOnly": False,
        "allowQuantityChanges": True,
        "itemIds": None,
        "includes": [{"quantity": "1", "name": "Themed Backdrop"}],
        "priceOptions": [{"label": "30 guests", "value": 5200}],
        "sortOrder": 5,
        "isActive": True,
    },
    {
        "id": "teal-party-bundle",
        "category": "party",
        "categoryLabel": "Party Packages",
        "title": "Teal Party Bundle",
        "description": "Party package for 50 guests.",
        "imageUrl": "cakes.jpg",
        "pax": "50",
        "price": Decimal("8400.00"),
        "bookingOnly": False,
        "allowQuantityChanges": True,
        "itemIds": None,
        "includes": [{"quantity": "1 set", "name": "Party Setup & Dessert Table"}],
        "priceOptions": [{"label": "50 guests", "value": 8400}],
        "sortOrder": 6,
        "isActive": True,
    },
    {
        "id": "food-bumble-b",
        "category": "bundle",
        "categoryLabel": "Food Bundles",
        "title": "Food Bumble B",
        "description": "Fresh & well cooked package.",
        "imageUrl": "meals.jpg",
        "pax": "20-30",
        "price": Decimal("13000.00"),
        "bookingOnly": False,
        "allowQuantityChanges": True,
        "itemIds": None,
        "includes": [
            {"quantity": '8"', "name": "Customized Cake by theme"},
            {"quantity": "1 large", "name": "Spaghetti"},
            {"quantity": "150 pcs", "name": "Lumpia Shanghai"},
            {"quantity": "30-35 pcs", "name": "Fried Chicken"},
            {"quantity": "30 pcs", "name": "Kiklam (3pcs per stick)"},
            {"quantity": "100 pcs", "name": "Puto Cheese"},
            {"quantity": "2 kls", "name": "Beef Steak"},
            {"quantity": "12-15 cups", "name": "Homemade Magnum Ice Cream"},
        ],
        "priceOptions": [{"label": "20-30 pax", "value": 13000}],
        "sortOrder": 7,
        "isActive": True,
    },
    {
        "id": "food-bumble-c",
        "category": "bundle",
        "categoryLabel": "Food Bundles",
        "title": "Food Bumble C",
        "description": "Premium bundle.",
        "imageUrl": "meals.jpg",
        "pax": "20-30",
        "price": Decimal("20000.00"),
        "bookingOnly": False,
        "allowQuantityChanges": True,
        "itemIds": None,
        "includes": [{"quantity": "1 set", "name": "Premium Food Bundle Spread"}],
        "priceOptions": [{"label": "20-30 pax", "value": 20000}],
        "sortOrder": 8,
        "isActive": True,
    },
    {
        "id": "made-to-order",
        "category": "bundle",
        "categoryLabel": "Food Bundles",
        "title": "Made to Order",
        "description": "A thoughtful selection of handcrafted favorites, prepared fresh for your celebration.",
        "imageUrl": "signature-cake.jpg",
        "pax": "Custom",
        "price": Decimal("0.00"),
        "bookingOnly": False,
        "allowQuantityChanges": True,
        "itemIds": ["signature-cake", "bento-cake", "berry-tart"],
        "includes": [
            {"quantity": "1", "name": "Signature Celebration Cake"},
            {"quantity": "1", "name": "Personalized Bento Cake"},
            {"quantity": "1", "name": "Fresh Berry Tart"},
        ],
        "priceOptions": [{"label": "Standard", "value": 0}],
        "sortOrder": 9,
        "isActive": True,
    },
]


async def _ensure_default_catering_packages(client: Prisma) -> None:
    # Auto-seeding disabled so database cleanups stay clean; packages are managed via Owner Admin.
    return None


@api.get("/admin/packages")
def list_admin_packages():
    auth_error = _authorize_resource(RESOURCES["catering-packages"], write=False)
    if auth_error:
        return auth_error
    identity = _current_identity()

    async def load_packages(client: Prisma):
        await _ensure_default_catering_packages(client)
        return await client.cateringpackage.find_many(
            order={"sortOrder": "asc"},
        )

    try:
        packages = _db(load_packages)
    except Exception:
        logger.exception("Could not load storefront packages")
        return _json_error("Could not load storefront packages", 500)

    return jsonify({
        "items": _serialize(packages),
        "canEdit": identity["role"] == "super_admin",
    })


@api.post("/admin/conversations/<conversation_id>/email-reply")
def send_conversation_email_reply(conversation_id: str):
    resource = RESOURCES["conversations"]
    permission_error = _authorize_resource(resource, write=True)
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    data = request.get_json(silent=True)
    if not isinstance(data, dict) or set(data) != {"message"}:
        return _json_error("A message is required", 400)
    message = data["message"]
    if not isinstance(message, str) or not message.strip() or len(message) > 10000:
        return _json_error("Message must be between 1 and 10000 characters", 400)
    message = message.strip()

    identity = _current_identity()
    branch_id = _branch_id_for_identity(identity)
    branch_filter = _branch_filter_for_model("conversation", branch_id)
    if branch_id is not None and not branch_filter and identity["role"] == "admin":
        return _json_error("This resource is not available in a branch context", 403)
    where = {"id": conversation_id, **branch_filter}

    async def find_conversation(client: Prisma):
        return await client.conversation.find_first(
            where=where,
            include={
                "customer": True,
                "messages": {"order_by": {"createdAt": "asc"}},
            },
        )

    try:
        conversation = _db(find_conversation)
    except Exception:
        logger.exception("Could not load conversation %s for email reply", conversation_id)
        return _json_error("Could not load the conversation", 500)
    if conversation is None:
        return _json_error("Conversation not found", 404)

    existing_messages = list(conversation.messages or [])
    already_replied = (
        str(conversation.status or "").strip().lower() == "archived"
        or any(str(getattr(m, "direction", "") or "").strip().lower() == "out" for m in existing_messages)
    )
    if already_replied:
        return _json_error(
            "This customer inquiry has already been replied to via email and archived.",
            409,
        )

    recipient = (conversation.email or "").strip()
    if not recipient and conversation.customer:
        recipient = (conversation.customer.email or "").strip()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", recipient):
        return _json_error("This conversation has no valid customer email address", 400)

    topic_clean = str(conversation.topic or "").strip()
    email_subject = f"Re: {topic_clean} — Angeliz Cakes" if topic_clean else "Reply from Angeliz Cakes"

    try:
        send_email_message(recipient, email_subject, message)
    except EmailConfigurationError as error:
        logger.exception("Email reply is not configured for conversation %s", conversation_id)
        return _json_error(str(error), 503)
    except EmailDeliveryError:
        logger.exception("Could not send email reply for conversation %s", conversation_id)
        return _json_error("Could not send the reply email", 502)

    async def save_reply_and_archive(client: Prisma):
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            saved_msg = await transaction.conversationmessage.create(
                data=_prepare_model_data("conversationmessage", {
                    "conversationId": conversation_id,
                    "direction": "out",
                    "content": message,
                }, creating=True)
            )
            updated_conv = await transaction.conversation.update(
                where={"id": conversation_id},
                data={"status": "archived", "unreadCount": 0},
            )
            if conversation_id.startswith("website-"):
                inquiry_id = conversation_id[len("website-"):]
                if inquiry_id:
                    await transaction.inquiry.update_many(
                        where={"id": inquiry_id},
                        data={"status": "archived"},
                    )
            return saved_msg, updated_conv

    try:
        saved_message, updated_conversation = _db(save_reply_and_archive)
    except Exception:
        logger.exception(
            "Email reply was sent but could not be saved for conversation %s",
            conversation_id,
        )
        return _json_error(
            "The email was sent, but the reply could not be saved to conversation history",
            500,
        )
    return jsonify({
        "item": _serialize(saved_message),
        "conversation": _serialize(updated_conversation),
        "archived": True,
    }), 201


async def _ensure_internal_message_table(client: Prisma) -> None:
    await client.execute_raw(
        """
        CREATE TABLE IF NOT EXISTS "InternalMessage" (
            "id" SERIAL PRIMARY KEY,
            "branchId" INTEGER NOT NULL,
            "senderRole" TEXT NOT NULL,
            "senderName" TEXT NOT NULL,
            "senderEmail" TEXT NOT NULL,
            "body" TEXT NOT NULL,
            "isReadByOwner" BOOLEAN NOT NULL DEFAULT FALSE,
            "isReadByBranch" BOOLEAN NOT NULL DEFAULT FALSE,
            "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """
    )
    await client.execute_raw(
        """
        CREATE INDEX IF NOT EXISTS "idx_internal_message_branch_created"
        ON "InternalMessage" ("branchId", "createdAt" ASC)
        """
    )


@api.get("/admin/internal-messages")
def list_internal_messages():
    permission_error = _authorize_resource(RESOURCES["conversations"])
    if permission_error:
        return permission_error

    identity = _current_identity()
    role = identity.get("role")
    admin_branch_id = identity.get("branchId") if role == "admin" else None
    if role == "admin" and not admin_branch_id:
        return _json_error("Branch assignment is required for internal messaging", 403)

    async def load_threads(client: Prisma):
        await _ensure_internal_message_table(client)
        if role == "super_admin":
            branches = await client.branch.find_many(
                where={"isActive": True},
                order={"id": "asc"},
            )
            rows = await client.query_raw(
                """
                SELECT "id", "branchId", "senderRole", "senderName", "senderEmail",
                       "body", "isReadByOwner", "isReadByBranch", "createdAt"
                FROM "InternalMessage"
                ORDER BY "createdAt" ASC, "id" ASC
                """
            )
        else:
            branches = await client.branch.find_many(
                where={"id": int(admin_branch_id)},
            )
            rows = await client.query_raw(
                """
                SELECT "id", "branchId", "senderRole", "senderName", "senderEmail",
                       "body", "isReadByOwner", "isReadByBranch", "createdAt"
                FROM "InternalMessage"
                WHERE "branchId" = $1
                ORDER BY "createdAt" ASC, "id" ASC
                """,
                int(admin_branch_id),
            )
        return branches, rows

    try:
        branches, rows = _db(load_threads)
    except Exception:
        logger.exception("Could not load internal messages")
        return _json_error("Could not load internal messages", 500)

    by_branch: dict[int, list[dict[str, Any]]] = {}
    for row in rows:
        bid = int(row.get("branchId"))
        created_at = row.get("createdAt")
        if isinstance(created_at, datetime):
            created_iso = created_at.isoformat()
        else:
            created_iso = str(created_at or "")
        by_branch.setdefault(bid, []).append({
            "id": int(row.get("id")),
            "branchId": bid,
            "senderRole": str(row.get("senderRole") or ""),
            "senderName": str(row.get("senderName") or ""),
            "senderEmail": str(row.get("senderEmail") or ""),
            "body": str(row.get("body") or ""),
            "isReadByOwner": bool(row.get("isReadByOwner")),
            "isReadByBranch": bool(row.get("isReadByBranch")),
            "createdAt": created_iso,
        })

    threads: list[dict[str, Any]] = []
    total_unread = 0
    for branch in branches:
        msgs = by_branch.get(branch.id, [])
        branch_code = f"BR-{branch.id:03d}"
        if role == "super_admin":
            unread = sum(1 for m in msgs if m["senderRole"] == "admin" and not m["isReadByOwner"])
            counterpart_name = branch.name
            counterpart_subtitle = f"Branch Manager · {branch.location or branch_code}"
        else:
            unread = sum(1 for m in msgs if m["senderRole"] == "super_admin" and not m["isReadByBranch"])
            counterpart_name = "Arch. Maria Mae Angela V. Guiriba"
            counterpart_subtitle = f"Owner · Super Admin ({branch.name})"
        total_unread += unread
        last_msg = msgs[-1] if msgs else None
        threads.append({
            "branchId": branch.id,
            "branchName": branch.name,
            "branchCode": branch_code,
            "counterpartName": counterpart_name,
            "counterpartSubtitle": counterpart_subtitle,
            "unreadCount": unread,
            "lastMessage": last_msg["body"] if last_msg else "",
            "lastAt": last_msg["createdAt"] if last_msg else "",
            "messages": msgs,
        })

    if role == "super_admin":
        threads.sort(key=lambda t: (0 if t["lastAt"] else 1, t["branchName"].lower()))
        with_msgs = [t for t in threads if t["lastAt"]]
        without_msgs = [t for t in threads if not t["lastAt"]]
        with_msgs.sort(key=lambda t: t["lastAt"], reverse=True)
        without_msgs.sort(key=lambda t: t["branchName"].lower())
        threads = with_msgs + without_msgs

    return jsonify({
        "threads": threads,
        "totalUnread": total_unread,
        "role": role,
    })


@api.post("/admin/internal-messages")
def send_internal_message():
    permission_error = _authorize_resource(RESOURCES["conversations"], write=True)
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    body = data.get("body")
    if not isinstance(body, str) or not body.strip() or len(body.strip()) > 4000:
        return _json_error("Message must be between 1 and 4000 characters", 400)
    body = body.strip()

    identity = _current_identity()
    role = identity.get("role")
    if role == "admin":
        branch_id = identity.get("branchId")
        if not branch_id:
            return _json_error("Branch assignment is required for internal messaging", 403)
    else:
        try:
            branch_id = int(data.get("branchId"))
        except (TypeError, ValueError):
            return _json_error("A valid branchId is required", 400)

    sender_email = str(identity.get("email") or "").strip()

    async def insert_message(client: Prisma):
        await _ensure_internal_message_table(client)
        branch = await client.branch.find_first(where={"id": int(branch_id)})
        if branch is None:
            return None
        if role == "super_admin":
            resolved_sender_name = "Arch. Maria Mae Angela V. Guiriba"
        else:
            resolved_sender_name = str(identity.get("name") or "").strip()
            if not resolved_sender_name and sender_email:
                staff_rec = await client.staffmember.find_first(
                    where={"email": sender_email, "branchId": int(branch_id)}
                )
                if staff_rec and staff_rec.name:
                    resolved_sender_name = staff_rec.name.strip()
            if not resolved_sender_name:
                resolved_sender_name = sender_email or branch.name or "Branch Manager"
        rows = await client.query_raw(
            """
            INSERT INTO "InternalMessage" (
                "branchId", "senderRole", "senderName", "senderEmail",
                "body", "isReadByOwner", "isReadByBranch"
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING "id", "branchId", "senderRole", "senderName", "senderEmail",
                      "body", "isReadByOwner", "isReadByBranch", "createdAt"
            """,
            int(branch_id),
            role,
            resolved_sender_name,
            sender_email,
            body,
            role == "super_admin",
            role == "admin",
        )
        return rows[0] if rows else None

    try:
        row = _db(insert_message)
    except Exception:
        logger.exception("Could not send internal message for branch %s", branch_id)
        return _json_error("Could not send internal message", 500)
    if row is None:
        return _json_error("Branch not found", 404)

    created_at = row.get("createdAt")
    return jsonify({
        "item": {
            "id": int(row.get("id")),
            "branchId": int(row.get("branchId")),
            "senderRole": str(row.get("senderRole") or ""),
            "senderName": str(row.get("senderName") or ""),
            "senderEmail": str(row.get("senderEmail") or ""),
            "body": str(row.get("body") or ""),
            "isReadByOwner": bool(row.get("isReadByOwner")),
            "isReadByBranch": bool(row.get("isReadByBranch")),
            "createdAt": created_at.isoformat() if isinstance(created_at, datetime) else str(created_at or ""),
        }
    }), 201


@api.patch("/admin/internal-messages/<int:branch_id>/read")
def mark_internal_messages_read(branch_id: int):
    permission_error = _authorize_resource(RESOURCES["conversations"], write=True)
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    identity = _current_identity()
    role = identity.get("role")
    if role == "admin" and int(identity.get("branchId") or 0) != branch_id:
        return _json_error("Cannot mark another branch's thread as read", 403)

    async def mark_read(client: Prisma):
        await _ensure_internal_message_table(client)
        if role == "super_admin":
            await client.execute_raw(
                """
                UPDATE "InternalMessage"
                SET "isReadByOwner" = TRUE
                WHERE "branchId" = $1 AND "isReadByOwner" = FALSE
                """,
                branch_id,
            )
        else:
            await client.execute_raw(
                """
                UPDATE "InternalMessage"
                SET "isReadByBranch" = TRUE
                WHERE "branchId" = $1 AND "isReadByBranch" = FALSE
                """,
                branch_id,
            )

    try:
        _db(mark_read)
    except Exception:
        logger.exception("Could not mark internal messages read for branch %s", branch_id)
        return _json_error("Could not update read status", 500)
    return jsonify({"ok": True}), 200


@api.post("/admin/customers/<int:customer_id>/email")
def send_customer_email(customer_id: int):
    permission_error = _authorize_resource(RESOURCES["customers"])
    if permission_error:
        return permission_error
    permission_error = _authorize_resource(RESOURCES["conversations"], write=True)
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    data = request.get_json(silent=True)
    if not isinstance(data, dict) or set(data) != {"message"}:
        return _json_error("A message is required", 400)
    message = data["message"]
    if not isinstance(message, str) or not message.strip() or len(message) > 10000:
        return _json_error("Message must be between 1 and 10000 characters", 400)
    message = message.strip()

    identity = _current_identity()
    branch_id = _branch_id_for_identity(identity)
    customer_where = {
        "id": customer_id,
        "passwordHash": {"not": None},
        **_branch_filter_for_model("customer", branch_id),
    }

    async def find_customer(client: Prisma):
        return await client.customer.find_first(
            where=customer_where,
            select={"id": True, "name": True, "email": True},
        )

    try:
        customer = _db(find_customer)
    except Exception:
        logger.exception("Could not load customer %s for email", customer_id)
        return _json_error("Could not load the customer", 500)
    if customer is None:
        return _json_error("Customer not found", 404)

    recipient = (customer.email or "").strip()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", recipient):
        return _json_error("This customer has no valid email address", 400)

    try:
        send_email_message(recipient, "Message from Angeliz Cakes", message)
    except EmailConfigurationError as error:
        logger.exception("Email is not configured for customer %s", customer_id)
        return _json_error(str(error), 503)
    except EmailDeliveryError:
        logger.exception("Could not send email to customer %s", customer_id)
        return _json_error("Could not send the customer email", 502)

    conversation_where = {
        "customerId": customer_id,
        **_branch_filter_for_model("conversation", branch_id),
    }
    new_conversation_id = f"customer-{customer_id}-{secrets.token_urlsafe(10)}"

    async def persist_message(client: Prisma):
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            conversation = await transaction.conversation.find_first(
                where=conversation_where
            )
            if conversation is None:
                conversation = await transaction.conversation.create(
                    data=_prepare_model_data("conversation", {
                        "id": new_conversation_id,
                        "customerId": customer_id,
                        "branchId": branch_id,
                        "contactName": customer.name or recipient,
                        "email": recipient,
                        "channel": "Email",
                        "topic": "Admin message",
                        "status": "open",
                        "unreadCount": 0,
                    }, creating=True)
                )
            else:
                conversation = await transaction.conversation.update(
                    where={"id": conversation.id},
                    data=_prepare_model_data("conversation", {
                        "contactName": customer.name or recipient,
                        "email": recipient,
                        "status": "open",
                    }, creating=False)
                )
            saved_message = await transaction.conversationmessage.create(
                data=_prepare_model_data("conversationmessage", {
                    "conversationId": conversation.id,
                    "direction": "out",
                    "content": message,
                }, creating=True)
            )
            return conversation, saved_message

    try:
        conversation, saved_message = _db(persist_message)
    except Exception:
        logger.exception(
            "Email was sent but could not be saved for customer %s",
            customer_id,
        )
        return _json_error(
            "The email was sent, but it could not be saved to conversation history",
            500,
        )
    return jsonify({
        "item": _serialize(saved_message),
        "conversation": _serialize(conversation),
    }), 201


@api.get("/customer/profile")
@_authenticated({"customer"})
def customer_profile():
    identity = _current_identity()

    async def find_profile(client: Prisma):
        return await client.customer.find_unique(where={"id": identity["id"]})

    try:
        customer = _db(find_profile)
    except Exception:
        logger.exception("Could not load customer profile")
        return _json_error("Could not load customer profile", 500)
    if customer is None:
        return _json_error("Customer account not found", 404)
    result = _serialize(customer)
    for private_field in (
        "passwordHash",
        "emailVerificationCodeHash",
        "emailVerificationExpiresAt",
        "emailVerificationSentAt",
        "emailVerificationAttempts",
        "passwordResetCodeHash",
        "passwordResetExpiresAt",
        "passwordResetSentAt",
        "passwordResetAttempts",
    ):
        result.pop(private_field, None)
    return jsonify({"profile": result})


@api.get("/customer/favorites")
@_authenticated({"customer"})
def customer_favorites():
    identity = _current_identity()

    async def find_favorites(client: Prisma):
        customer = await client.customer.find_unique(where={"id": identity["id"]})
        if customer is None:
            return None
        product_ids = list(dict.fromkeys(customer.favoriteProducts or []))
        if not product_ids:
            return []
        return await client.product.find_many(
            where={"id": {"in": product_ids}, "isActive": True}
        )

    try:
        products = _db(find_favorites)
    except Exception:
        logger.exception("Could not load customer favorites")
        return _json_error("Could not load customer favorites", 500)
    if products is None:
        return _json_error("Customer account not found", 404)
    return jsonify({"items": _serialize(products)})


@api.put("/customer/favorites")
@_authenticated({"customer"})
def update_customer_favorites():
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or set(data) != {"productIds"}:
        return _json_error("productIds must be provided as an array", 400)
    product_ids = data["productIds"]
    if (
        not isinstance(product_ids, list)
        or any(type(product_id) is not int or product_id <= 0 for product_id in product_ids)
    ):
        return _json_error("productIds must be an array of positive integers", 400)
    product_ids = list(dict.fromkeys(product_ids))
    identity = _current_identity()

    async def save_favorites(client: Prisma):
        if product_ids:
            products = await client.product.find_many(
                where={"id": {"in": product_ids}, "isActive": True}
            )
            if {product.id for product in products} != set(product_ids):
                raise ValueError("Favorites must reference active products")
        customer = await client.customer.update(
            where={"id": identity["id"]},
            data={"favoriteProducts": product_ids},
        )
        return customer.favoriteProducts

    try:
        saved_ids = _db(save_favorites)
    except ValueError as error:
        return _json_error(str(error), 400)
    except Exception:
        logger.exception("Could not save customer favorites")
        return _json_error("Could not save customer favorites", 500)
    return jsonify({"productIds": saved_ids})


@api.get("/customer/orders")
@_authenticated({"customer"})
def customer_orders():
    identity = _current_identity()

    async def find_orders(client: Prisma):
        orders, bookings, booking_feedbacks = await asyncio.gather(
            client.order.find_many(
                where={"customerId": identity["id"]},
                include={
                    "customer": True,
                    "items": {
                        "include": {
                            "product": True,
                            "customCakeRequest": {"include": {"referenceImages": True}},
                        }
                    },
                    "customerFeedback": True,
                    "paymentAttempts": True,
                },
                order={"createdAt": "desc"},
            ),
            client.cateringbooking.find_many(
                where={
                    "OR": [
                        {"customerId": identity["id"]},
                        {"email": identity["email"]},
                    ]
                },
                order={"createdAt": "desc"},
            ),
            client.customerfeedback.find_many(
                where={
                    "customerId": identity["id"],
                    "bookingId": {"not": None},
                },
            ),
        )
        return orders, bookings, booking_feedbacks

    try:
        orders, bookings, booking_feedbacks = _db(find_orders)
        items = _serialize(orders)
        for order in items:
            customer = order.get("customer")
            if isinstance(customer, dict):
                _strip_customer_secrets(customer)
            for it in order.get("items") or []:
                req = it.get("customCakeRequest")
                if isinstance(req, dict) and isinstance(req.get("referenceImages"), list):
                    for img in req["referenceImages"]:
                        if isinstance(img, dict):
                            img.pop("imageData", None)
        fb_by_booking: dict[str, list[dict[str, Any]]] = {}
        for fb in _serialize(booking_feedbacks):
            bid = fb.get("bookingId")
            if bid:
                fb_by_booking.setdefault(str(bid), []).append(fb)
        serialized_bookings = _serialize(bookings)
        for bk in serialized_bookings:
            bk["customerFeedback"] = fb_by_booking.get(str(bk.get("id")), [])
        return jsonify({"items": items, "bookings": serialized_bookings})
    except Exception:
        logger.exception("Could not load customer orders")
        return _json_error("Could not load customer orders", 500)


@api.post("/customer/orders/<int:order_id>/received")
@_authenticated({"customer"})
def mark_customer_order_received(order_id: int):
    identity = _current_identity()

    async def mark_received(client: Prisma):
        order = await client.order.find_first(
            where={"id": order_id, "customerId": identity["id"]}
        )
        if order is None:
            return None
        order_status = str(order.status or "").strip().lower()
        prod_status = str(order.productionStatus or "").strip().lower()
        if order_status == "completed" or prod_status == "completed":
            return order
        pay_status = str(order.paymentStatus or "").strip().lower()
        if pay_status not in {"paid", "completed"}:
            raise ValueError("Please complete payment before marking this order as received")
        if order_status != "ready" and prod_status != "ready":
            raise ValueError("Only ready orders can be marked as received")
        return await client.order.update(
            where={"id": order_id},
            data={"status": "completed", "productionStatus": "Completed"},
            include={
                "customer": True,
                "items": {
                    "include": {
                        "product": True,
                        "customCakeRequest": {"include": {"referenceImages": True}},
                    }
                },
                "customerFeedback": True,
            },
        )

    try:
        order = _db(mark_received)
    except ValueError as error:
        return _json_error(str(error), 409)
    except Exception:
        logger.exception("Could not update received status for order %s", order_id)
        return _json_error("Could not update order status", 500)
    if order is None:
        return _json_error("Order not found", 404)
    return jsonify({"item": _serialize(order)})


@api.post("/customer/bookings/<string:booking_id>/received")
@_authenticated({"customer"})
def mark_customer_booking_received(booking_id: str):
    identity = _current_identity()

    async def mark_received(client: Prisma):
        booking = await client.cateringbooking.find_first(
            where={
                "id": booking_id,
                "OR": [
                    {"customerId": identity["id"]},
                    {"email": identity["email"]},
                ],
            }
        )
        if booking is None:
            return None
        st = str(booking.status or "").strip().lower()
        bs = str(booking.bookingStatus or "").strip().lower()
        if st == "completed" or bs == "completed":
            return booking
        pay_status = str(booking.paymentStatus or "").strip().lower()
        if pay_status not in {"paid", "completed"}:
            raise ValueError("Please complete payment before marking this booking as received")
        if st != "ready" and bs != "ready":
            raise ValueError("Only ready bookings can be marked as received")
        return await client.cateringbooking.update(
            where={"id": booking.id},
            data={"status": "completed", "bookingStatus": "Completed"},
        )

    try:
        booking = _db(mark_received)
    except ValueError as error:
        return _json_error(str(error), 409)
    except Exception:
        logger.exception("Could not update received status for booking %s", booking_id)
        return _json_error("Could not update booking status", 500)
    if booking is None:
        return _json_error("Booking not found", 404)
    return jsonify({"item": _serialize(booking)})


@api.post("/customer/bookings/<string:booking_id>/feedback")
@_authenticated({"customer"})
def create_booking_feedback(booking_id: str):
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or set(data) != {"rating", "message"}:
        return _json_error("rating and message are required", 400)
    try:
        rating = int(data["rating"])
    except (TypeError, ValueError):
        return _json_error("rating must be an integer from 1 to 5", 400)
    message = data.get("message")
    if rating < 1 or rating > 5 or not isinstance(message, str) or not message.strip():
        return _json_error("rating must be 1 to 5 and message cannot be empty", 400)
    identity = _current_identity()

    async def save_feedback(client: Prisma):
        booking = await client.cateringbooking.find_first(
            where={
                "id": booking_id,
                "OR": [
                    {"customerId": identity["id"]},
                    {"email": identity["email"]},
                ],
            },
            include={"customer": True},
        )
        if booking is None:
            return None
        st = str(booking.status or "").strip().lower()
        bs = str(booking.bookingStatus or "").strip().lower()
        if st != "completed" and bs != "completed":
            raise ValueError("Feedback is available after booking completion")
        existing = await client.customerfeedback.find_first(
            where={"bookingId": booking.id, "customerId": identity["id"]}
        )
        if existing is not None:
            raise ValueError("Feedback has already been submitted for this booking")
        return await client.customerfeedback.create(data=_prepare_model_data("customerfeedback", {
            "customerId": identity["id"],
            "bookingId": booking.id,
            "branchId": booking.branchId,
            "customerName": booking.customer.name if booking.customer else booking.clientName,
            "rating": rating,
            "message": message.strip(),
            "source": "web",
        }, creating=True))

    try:
        feedback = _db(save_feedback)
    except ValueError as error:
        return _json_error(str(error), 409)
    except Exception:
        logger.exception("Could not save feedback for booking %s", booking_id)
        return _json_error("Could not save feedback", 500)
    if feedback is None:
        return _json_error("Booking not found", 404)
    return jsonify({"item": _serialize(feedback)}), 201


@api.post("/customer/orders/<int:order_id>/feedback")
@_authenticated({"customer"})
def create_order_feedback(order_id: int):
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or set(data) != {"rating", "message"}:
        return _json_error("rating and message are required", 400)
    try:
        rating = int(data["rating"])
    except (TypeError, ValueError):
        return _json_error("rating must be an integer from 1 to 5", 400)
    message = data.get("message")
    if rating < 1 or rating > 5 or not isinstance(message, str) or not message.strip():
        return _json_error("rating must be 1 to 5 and message cannot be empty", 400)
    identity = _current_identity()

    async def save_feedback(client: Prisma):
        order = await client.order.find_first(
            where={"id": order_id, "customerId": identity["id"]},
            include={"customer": True},
        )
        if order is None:
            return None
        if order.status != "completed":
            raise ValueError("Feedback is available after order completion")
        existing = await client.customerfeedback.find_first(
            where={"orderId": order_id, "customerId": identity["id"]}
        )
        if existing is not None:
            raise ValueError("Feedback has already been submitted for this order")
        return await client.customerfeedback.create(data=_prepare_model_data("customerfeedback", {
            "customerId": identity["id"],
            "orderId": order_id,
            "branchId": order.branchId,
            "customerName": order.customer.name if order.customer else None,
            "rating": rating,
            "message": message.strip(),
            "source": "web",
        }, creating=True))

    try:
        feedback = _db(save_feedback)
    except ValueError as error:
        return _json_error(str(error), 409)
    except Exception:
        logger.exception("Could not save feedback for order %s", order_id)
        return _json_error("Could not save feedback", 500)
    if feedback is None:
        return _json_error("Order not found", 404)
    return jsonify({"item": _serialize(feedback)}), 201


@api.post("/customer/bookings/<string:booking_id>/pay")
@_authenticated({"customer"})
def pay_customer_booking(booking_id: str):
    data = request.get_json(silent=True) or {}
    payment_method = str(data.get("paymentMethod") or "").strip()
    if not payment_method or len(payment_method) > 60:
        return _json_error("Please choose a valid payment method", 400)
    identity = _current_identity()

    async def mark_booking_paid(client: Prisma):
        booking = await client.cateringbooking.find_first(
            where={
                "id": booking_id,
                "OR": [
                    {"customerId": identity["id"]},
                    {"email": identity["email"]},
                ],
            }
        )
        if booking is None:
            return None
        if booking.confirmedPrice is None or Decimal(str(booking.confirmedPrice)) <= 0:
            raise ValueError("A quote must be confirmed by the bakery before payment")
        if str(booking.paymentStatus or "").strip().lower() == "paid":
            return booking
        async with client.tx() as transaction:
            updated_booking = await transaction.cateringbooking.update(
                where={"id": booking.id},
                data={
                    "paymentMethod": payment_method,
                    "paymentStatus": "paid",
                    "status": "confirmed",
                    "bookingStatus": "Confirmed",
                },
            )
            await transaction.customer.update(
                where={"id": identity["id"]},
                data={
                    "orderCount": {"increment": 1},
                    "totalSpent": {"increment": Decimal(str(booking.confirmedPrice))},
                    "lastOrderDate": datetime.now(timezone.utc),
                },
            )
            return updated_booking

    try:
        updated = _db(mark_booking_paid)
    except ValueError as error:
        return _json_error(str(error), 409)
    except Exception:
        logger.exception("Could not record booking payment for %s", booking_id)
        return _json_error("Could not process booking payment", 500)
    if updated is None:
        return _json_error("Booking not found", 404)
    return jsonify({"item": _serialize(updated)})


@api.post("/customer/orders/<int:order_id>/pay")
@_authenticated({"customer"})
def pay_customer_order(order_id: int):
    data = request.get_json(silent=True) or {}
    payment_method = str(data.get("paymentMethod") or "").strip()
    if not payment_method or len(payment_method) > 64:
        return _json_error("Please choose a valid payment method", 400)
    identity = _current_identity()

    async def mark_order_paid(client: Prisma):
        order = await client.order.find_first(
            where={"id": order_id, "customerId": identity["id"]}
        )
        if order is None:
            return None
        st = str(order.status or "").strip().lower()
        if st == "cancelled":
            raise ValueError("Cancelled orders cannot be paid")
        if st == "pending":
            raise ValueError("This order must be confirmed by the bakery before payment")
        if Decimal(str(order.totalAmount or 0)) <= 0:
            raise ValueError("Order total must be confirmed before payment")
        if str(order.paymentStatus or "").strip().lower() in {"paid", "completed"}:
            return order
        return await client.order.update(
            where={"id": order.id},
            data={
                "paymentMethod": payment_method,
                "paymentStatus": "paid",
            },
            include={
                "customer": True,
                "items": {
                    "include": {
                        "product": True,
                        "customCakeRequest": {"include": {"referenceImages": True}},
                    }
                },
                "customerFeedback": True,
            },
        )

    try:
        updated = _db(mark_order_paid)
    except ValueError as error:
        return _json_error(str(error), 409)
    except Exception:
        logger.exception("Could not record order payment for %s", order_id)
        return _json_error("Could not process order payment", 500)
    if updated is None:
        return _json_error("Order not found", 404)
    return jsonify({"item": _serialize(updated)})


@api.post("/customer/orders")
@_authenticated({"customer"})
def create_customer_order():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    delivery_date_value = data.get("deliveryDate")
    delivery_date = None
    if delivery_date_value not in (None, ""):
        if not isinstance(delivery_date_value, str):
            return _json_error("deliveryDate must be a date in YYYY-MM-DD format", 400)
        try:
            delivery_date = datetime.combine(
                date.fromisoformat(delivery_date_value),
                datetime.min.time(),
                tzinfo=timezone.utc,
            )
        except ValueError:
            return _json_error("deliveryDate must be a valid date in YYYY-MM-DD format", 400)

    items = data.get("items")
    if not isinstance(items, list) or not items:
        return _json_error("At least one product is required", 400)
    try:
        branch_id = int(data.get("branchId"))
        normalized_items = [
            {
                "sku": str(item["sku"]).strip(),
                "quantity": int(item["quantity"]),
                "flavor": str(item.get("flavor") or "").strip(),
            }
            for item in items
        ]
    except (KeyError, TypeError, ValueError):
        return _json_error("branchId and valid product SKUs and quantities are required", 400)
    if any(
        not item["sku"] or item["quantity"] < 1 or item["quantity"] > 100
        for item in normalized_items
    ):
        return _json_error("Each item needs a SKU and a quantity between 1 and 100", 400)
    if len({item["sku"] for item in normalized_items}) != len(normalized_items):
        return _json_error("Each product may only appear once", 400)
    supported_fields = {
        "branchId", "items", "deliveryDate", "deliveryTime", "deliveryAddress",
        "deliveryCity", "deliveryPostalCode", "isPickup", "paymentMethod",
        "specialInstructions", "additionalInformation", "retouches",
        "isForSomeoneElse", "recipientName",
        "recipientPhone", "recipientAddress", "giftMessage",
    }
    if set(data) - supported_fields:
        return _json_error("Unsupported order fields", 400)
    identity = _current_identity()
    is_for_someone_else = data.get("isForSomeoneElse", False)
    if type(is_for_someone_else) is not bool:
        return _json_error("isForSomeoneElse must be a boolean", 400)
    recipient_name = data.get("recipientName")
    recipient_phone = data.get("recipientPhone")
    if is_for_someone_else:
        if (
            not isinstance(recipient_name, str)
            or not recipient_name.strip()
            or len(recipient_name.strip()) > 120
            or not isinstance(recipient_phone, str)
            or not recipient_phone.strip()
            or len(recipient_phone.strip()) > 120
        ):
            return _json_error(
                "A recipient name and contact are required when ordering for someone else",
                400,
            )
    elif recipient_name not in (None, "") or recipient_phone not in (None, ""):
        return _json_error(
            "Recipient details are only accepted when ordering for someone else",
            400,
        )
    delivery_address = data.get("deliveryAddress")
    is_pickup = data.get("isPickup", False)
    if type(is_pickup) is not bool:
        return _json_error("isPickup must be a boolean", 400)
    if not is_pickup and (
        not isinstance(delivery_address, str) or not delivery_address.strip()
    ):
        return _json_error("A delivery address is required for delivery orders", 400)

    async def create_order(client: Prisma):
        def _clean_optional_str(value: Any) -> str | None:
            return value.strip() if isinstance(value, str) and value.strip() else None

        payment_method = data.get("paymentMethod")
        if payment_method is not None and (
            not isinstance(payment_method, str) or len(payment_method.strip()) > 64
        ):
            raise ValueError("Invalid payment method")
        normalized_payment_method = _clean_optional_str(payment_method)
        branch = await client.branch.find_unique(where={"id": branch_id})
        if branch is None or not branch.isActive:
            raise ValueError("Selected branch is unavailable")
        products = await client.product.find_many(
            where={
                "sku": {"in": [item["sku"] for item in normalized_items]},
                "isActive": True,
                "showOnline": True,
            },
            include={
                "branchInventories": {"where": {"branchId": branch_id}},
            },
        )
        products_by_sku = {product.sku: product for product in products}
        if len(products_by_sku) != len(normalized_items):
            raise ValueError("One or more selected products are unavailable")
        line_items = []
        subtotal = Decimal("0.00")
        for item in normalized_items:
            product = products_by_sku[item["sku"]]
            branch_inv = next(
                (
                    inv
                    for inv in (getattr(product, "branchInventories", None) or [])
                    if inv.branchId == branch_id
                ),
                None,
            )
            if branch_inv is not None and branch_inv.price is not None:
                unit_price = Decimal(str(branch_inv.price))
            else:
                unit_price = Decimal(str(product.basePrice))
            line_total = unit_price * item["quantity"]
            subtotal += line_total
            line_items.append({
                "productId": product.id,
                "quantity": item["quantity"],
                "pricePerUnit": unit_price,
                "subtotal": line_total,
                "customizations": item["flavor"] or None,
            })
        active_promos = await client.promotion.find_many(where={"isActive": True})
        now_utc = datetime.now(timezone.utc)
        discount_total = Decimal("0.00")
        for item, line_item in zip(normalized_items, line_items):
            product = products_by_sku[item["sku"]]
            p_targets = [
                str(product.subCategory or "").strip(),
                str(product.category or "").strip(),
            ]
            item_disc = _compute_best_promo_discount(
                active_promos,
                Decimal(str(line_item["subtotal"])),
                p_targets,
                now_utc,
            )
            discount_total += item_disc
        final_total = max(Decimal("0.00"), (subtotal - discount_total).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
        order_data = {
            "orderNumber": f"W-{secrets.token_hex(3).upper()}",
            "orderType": "menu",
            "customerId": identity["id"],
            "branchId": branch_id,
            "status": "pending",
            "productionStatus": "Preparing",
            "deliveryDate": delivery_date,
            "deliveryTime": _clean_optional_str(data.get("deliveryTime")),
            "deliveryAddress": _clean_optional_str(delivery_address),
            "deliveryCity": _clean_optional_str(data.get("deliveryCity")),
            "deliveryPostalCode": _clean_optional_str(data.get("deliveryPostalCode")),
            "isPickup": is_pickup,
            "isForSomeoneElse": is_for_someone_else,
            "recipientName": recipient_name.strip() if is_for_someone_else else None,
            "recipientPhone": recipient_phone.strip() if is_for_someone_else else None,
            "recipientAddress": (
                _clean_optional_str(data.get("recipientAddress"))
                if is_for_someone_else
                else None
            ),
            "giftMessage": _clean_optional_str(data.get("giftMessage")),
            "subtotal": subtotal,
            "discountAmount": discount_total,
            "totalAmount": final_total,
            "paymentStatus": "unpaid",
            "paymentMethod": normalized_payment_method,
            "specialInstructions": _clean_optional_str(data.get("specialInstructions")),
            "additionalInformation": _clean_optional_str(data.get("additionalInformation")),
            "retouches": data.get("retouches") if isinstance(data.get("retouches"), dict) else None,
            "channel": "web",
        }
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            order = await transaction.order.create(data=_prepare_model_data(
                "order",
                order_data,
                creating=True,
            ))
            for line_item in line_items:
                await transaction.orderitem.create(data=_prepare_model_data(
                    "orderitem",
                    {"orderId": order.id, **line_item},
                    creating=True,
                ))
            await transaction.customer.update(
                where={"id": identity["id"]},
                data={
                    "totalSpent": {"increment": final_total},
                    "orderCount": {"increment": 1},
                    "lastOrderDate": datetime.now(timezone.utc),
                },
            )
        hydrated = await client.order.find_unique(
            where={"id": order.id},
            include={
                "customer": True,
                "items": {"include": {"product": True, "customCakeRequest": True}},
            },
        )
        return hydrated or order

    try:
        order = _db(create_order)
    except ValueError as error:
        return _json_error(str(error), 400)
    except (prisma_errors.RecordNotFoundError, prisma_errors.ForeignKeyViolationError):
        logger.exception("Customer order reference error")
        return _json_error(
            "Your account or selected branch could not be verified. Please refresh and sign in again.",
            400,
        )
    except Exception:
        logger.exception("Could not create customer order")
        return _json_error("Could not place order", 500)
    serialized_order = _serialize(order)
    customer = serialized_order.get("customer")
    if isinstance(customer, dict):
        _strip_customer_secrets(customer)
    return jsonify({"item": serialized_order}), 201


@api.post("/public/inquiries")
def create_public_inquiry():
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    required = ("customerName", "summary", "type")
    if any(not isinstance(data.get(field), str) or not data[field].strip() for field in required):
        return _json_error("customerName, summary, and type are required", 400)
    fields = {
        "branchId", "customerName", "phone", "email", "eventDate", "summary",
        "type", "estimatedBudget", "details", "notes",
    }
    if set(data) - fields:
        return _json_error("Unsupported inquiry fields", 400)
    if data["type"] == "website_contact":
        details = data.get("details")
        if (
            not isinstance(data.get("email"), str)
            or not data["email"].strip()
            or not isinstance(details, dict)
            or not isinstance(details.get("subject"), str)
            or not details["subject"].strip()
        ):
            return _json_error("A valid email, subject, and message are required", 400)
    record_data = {"id": secrets.token_urlsafe(18), **data}
    identity = _current_identity()
    if identity and identity.get("role") == "customer":
        record_data["customerId"] = identity["id"]
    is_website_contact = data["type"] == "website_contact"
    if is_website_contact:
        try:
            record_data["branchId"] = int(data.get("branchId"))
        except (TypeError, ValueError):
            return _json_error("Select a branch for your message", 400)

    async def create_inquiry(client: Prisma):
        if not is_website_contact:
            return await client.inquiry.create(data=_prepare_model_data(
                "inquiry",
                record_data,
                creating=True,
            ))
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            branch = await transaction.branch.find_first(
                where={"id": record_data["branchId"], "isActive": True}
            )
            if branch is None:
                raise ValueError("Selected branch is unavailable")
            inquiry = await transaction.inquiry.create(data=_prepare_model_data(
                "inquiry",
                record_data,
                creating=True,
            ))
            subject = data["details"]["subject"].strip()
            conversation_id = f"website-{record_data['id']}"
            conversation_data = {
                "id": conversation_id,
                "branchId": record_data["branchId"],
                "customerId": record_data.get("customerId"),
                "contactName": data["customerName"].strip(),
                "contact": str(data.get("phone") or "").strip() or None,
                "email": data.get("email"),
                "channel": "Website",
                "topic": subject,
                "status": "open",
                "unreadCount": 1,
                "filterType": "inquiry",
                "tag": "Website inquiry",
            }
            conversation = await transaction.conversation.create(
                data=_prepare_model_data(
                    "conversation",
                    conversation_data,
                    creating=True,
                )
            )
            await transaction.conversationmessage.create(data=_prepare_model_data(
                "conversationmessage",
                {
                    "conversationId": conversation.id,
                    "direction": "in",
                    "content": data["summary"].strip(),
                },
                creating=True,
            ))
            return inquiry

    try:
        return jsonify({"item": _serialize(_db(create_inquiry))}), 201
    except Exception:
        logger.exception("Could not create public inquiry")
        return _json_error("Could not submit inquiry; verify its details", 400)


@api.post("/public/catering-bookings")
def create_public_catering_booking():
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    fields = {
        "branchId", "clientName", "phone", "email", "eventDate", "eventTime",
        "eventType", "venue", "guestCount", "notes", "packageId",
        "priceOptionLabel", "fulfillmentMethod", "deliveryAddress",
        "isForSomeoneElse", "recipientName", "recipientContact",
        "recipientAddress", "giftMessage", "additionalInformation",
        "paymentMethod", "inclusions", "unselectedInclusions",
    }
    if set(data) - fields:
        return _json_error("Unsupported catering booking fields", 400)
    required = (
        "branchId", "clientName", "email", "eventDate", "eventType",
        "packageId", "priceOptionLabel",
    )
    if any(data.get(field) in (None, "") for field in required):
        return _json_error("Required catering booking details are missing", 400)
    if not all(
        isinstance(data[field], str) and data[field].strip()
        for field in ("clientName", "email", "eventDate", "eventType", "packageId", "priceOptionLabel")
    ):
        return _json_error("Catering booking text fields must be non-empty strings", 400)
    try:
        branch_id = int(data["branchId"])
        event_date = datetime.combine(
            date.fromisoformat(data["eventDate"]),
            datetime.min.time(),
        )
        guest_count = int(data["guestCount"]) if data.get("guestCount") not in (None, "") else None
    except (TypeError, ValueError):
        return _json_error("branchId, eventDate, or guestCount is invalid", 400)
    if guest_count is not None and not 1 <= guest_count <= 10000:
        return _json_error("guestCount must be between 1 and 10000", 400)
    identity = _current_identity()

    async def create_booking(client: Prisma):
        package = await client.cateringpackage.find_unique(
            where={"id": data["packageId"]}
        )
        if package is None or not package.isActive:
            raise ValueError("Selected catering package is unavailable")
        options = package.priceOptions if isinstance(package.priceOptions, list) else []
        selected_option = next(
            (
                option for option in options
                if isinstance(option, dict)
                and option.get("label") == data["priceOptionLabel"]
            ),
            None,
        )
        if selected_option is None:
            if getattr(package, "bookingOnly", False) or not options:
                selected_option = {
                    "label": data["priceOptionLabel"] or package.pax or "Booking Request",
                    "value": float(package.price or 0),
                }
            else:
                raise ValueError("Selected package price is unavailable")
        branch = await client.branch.find_unique(where={"id": branch_id})
        if branch is None or not branch.isActive:
            raise ValueError("Selected branch is unavailable")

        if not identity:
            raise PermissionError("Please sign in with a registered customer account to book a package.")
        if identity.get("role") != "customer":
            raise PermissionError("Package bookings are strictly for registered customer accounts.")
        cust = await client.customer.find_unique(where={"id": identity["id"]})
        if cust is None or not cust.isActive or cust.isBlocked:
            raise PermissionError("Your customer account is not eligible to submit bookings.")
        raw_total = Decimal(str(selected_option["value"] or 0)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        pkg_cat_map = {
            "grazing": "Grazing Tables",
            "pastry": "Pastry Buffets",
            "party": "Party Packages",
            "bundle": "Food Bundles",
        }
        pkg_cat_key = str(package.category or "").strip().lower()
        active_promos = await client.promotion.find_many(where={"isActive": True})
        discount_amt = (
            _compute_best_promo_discount(
                active_promos,
                raw_total,
                [pkg_cat_map.get(pkg_cat_key, pkg_cat_key), pkg_cat_key, str(package.title or "")],
                datetime.now(timezone.utc),
            )
            if raw_total > 0
            else Decimal("0.00")
        )
        final_total = max(Decimal("0.00"), (raw_total - discount_amt).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
        payment_method_val = str(data.get("paymentMethod") or "").strip()[:64] or None
        is_for_someone_else = bool(data.get("isForSomeoneElse", False))

        record_data: dict[str, Any] = {
            "id": secrets.token_urlsafe(18),
            "bookingNumber": f"BK-{secrets.token_hex(3).upper()}",
            "branchId": branch_id,
            "clientName": data["clientName"].strip(),
            "email": data["email"].strip().lower(),
            "eventDate": event_date,
            "eventType": data["eventType"].strip(),
            "packageId": package.id,
            "packageTitle": package.title,
            "bookingStatus": "Booking Requested",
            "total": final_total,
            "confirmedPrice": None,
            "priceStatus": None,
            "paymentStatus": "unpaid",
            "paymentMethod": payment_method_val,
            "isForSomeoneElse": is_for_someone_else,
            "menu": {
                "packageId": package.id,
                "packageTitle": package.title,
                "priceOption": selected_option,
                "originalTotal": str(raw_total),
                "discountAmount": str(discount_amt),
            },
        }
        for field in (
            "phone", "eventTime", "venue", "notes",
            "fulfillmentMethod", "deliveryAddress", "additionalInformation",
            "giftMessage",
        ):
            value = data.get(field)
            if value is not None:
                cleaned = value.strip() if isinstance(value, str) else value
                if cleaned != "":
                    record_data[field] = cleaned
        if is_for_someone_else:
            for field in ("recipientName", "recipientContact", "recipientAddress"):
                value = data.get(field)
                if isinstance(value, str) and value.strip():
                    record_data[field] = value.strip()
        if isinstance(data.get("inclusions"), list):
            record_data["inclusions"] = data["inclusions"]
        if isinstance(data.get("unselectedInclusions"), list):
            record_data["unselectedInclusions"] = data["unselectedInclusions"]
        if guest_count is not None:
            record_data["guestCount"] = guest_count
        if identity and identity.get("role") == "customer":
            record_data["customerId"] = identity["id"]
        return await client.cateringbooking.create(data=_prepare_model_data(
            "cateringbooking",
            record_data,
            creating=True,
        ))

    try:
        return jsonify({"item": _serialize(_db(create_booking))}), 201
    except PermissionError as error:
        return _json_error(str(error), 401 if not identity else 403)
    except ValueError as error:
        return _json_error(str(error), 400)
    except Exception:
        logger.exception("Could not create public catering booking")
        return _json_error("Could not submit catering booking; verify its details", 400)


_CAKE_PREVIEW_RATE_BUCKETS: dict[str, list[float]] = {}


def _check_cake_preview_rate_limit(client_key: str) -> bool:
    now = time.monotonic()
    window_sec = 600.0
    max_requests = max(1, int(os.environ.get("GEMINI_PREVIEW_MAX_PER_10MIN", "8")))
    recent = [t for t in _CAKE_PREVIEW_RATE_BUCKETS.get(client_key, []) if now - t < window_sec]
    if len(recent) >= max_requests:
        _CAKE_PREVIEW_RATE_BUCKETS[client_key] = recent
        return False
    recent.append(now)
    _CAKE_PREVIEW_RATE_BUCKETS[client_key] = recent
    return True


def _call_gemini_image_api(
    api_key: str,
    model_name: str,
    parts: list[dict[str, Any]],
) -> tuple[str, str]:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model_name}:generateContent?key={api_key}"
    )
    payload = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {
            "responseModalities": ["IMAGE", "TEXT"],
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        raw_body = resp.read().decode("utf-8")
    parsed = json.loads(raw_body)
    for candidate in parsed.get("candidates") or []:
        content = candidate.get("content") or {}
        for part in content.get("parts") or []:
            inline = part.get("inlineData") or part.get("inline_data")
            if isinstance(inline, dict) and inline.get("data"):
                mime = str(inline.get("mimeType") or inline.get("mime_type") or "image/png")
                return mime, str(inline["data"])
    raise ValueError("Gemini did not return an image in its response")


@api.post("/public/custom-cake-preview")
def generate_public_custom_cake_preview():
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return jsonify({
            "error": "AI cake preview is not configured yet. Add GEMINI_API_KEY to .env to enable live previews.",
            "code": "GEMINI_NOT_CONFIGURED",
        }), 503

    client_ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "unknown").split(",")[0].strip()
    identity = _current_identity()
    rate_key = f"cust:{identity['id']}" if identity and identity.get("id") else f"ip:{client_ip}"
    if not _check_cake_preview_rate_limit(rate_key):
        return _json_error("Preview limit reached. Please wait a few minutes before generating another preview.", 429)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)

    def _clean(key: str, max_len: int = 160) -> str:
        val = str(data.get(key) or "").strip()
        return val[:max_len]

    occasion = _clean("occasion", 80) or "Celebration"
    theme = _clean("theme", 120) or "Classic elegant"
    color = _clean("color", 80)
    structure_type = _clean("structureType", 40)
    layers = _clean("layers", 60) or "Standard layers"
    tiers = _clean("tiers", 60) or "1 tier"
    tier_sizes = _clean("tierSizes", 220)
    flavor = _clean("flavor", 80) or "Vanilla"
    frosting = _clean("frosting", 100) or "Buttercream"
    outer_finish = _clean("outerFinish", 120)
    add_ons = _clean("addOns", 200)
    dedication = _clean("dedication", 120)
    notes = _clean("notes", 600)
    gift_message = _clean("giftMessage", 200)
    variation = int(data.get("variation") or 0) if str(data.get("variation") or "0").isdigit() else 0

    spec_lines = [
        f"- Occasion: {occasion}",
        f"- Theme & Color Palette: {theme}",
    ]
    if color:
        spec_lines.append(f"- Primary Color Palette: {color}")
    if structure_type:
        spec_lines.append(f"- Cake Structure Type: {structure_type}")
    spec_lines.extend([
        f"- Number of Tiers (follow EXACTLY): {tiers}",
        f"- Cake Layers: {layers}",
        f"- Flavor: {flavor}",
        f"- Base Frosting: {frosting}",
    ])
    if outer_finish:
        spec_lines.append(f"- Outer Finish: {outer_finish}")
    if add_ons and add_ons.lower() != "none (skipped)":
        spec_lines.append(f"- Add-ons / Toppers / Accents: {add_ons}")
    if tier_sizes:
        spec_lines.append(f"- Proportions / Dimensions: {tier_sizes}")
    if dedication:
        spec_lines.append(f'- Dedication Text on Cake (spell EXACTLY): "{dedication}"')
    if notes:
        spec_lines.append(f"- Extra Baker Notes / Cake Details (follow closely): {notes}")
    if gift_message:
        spec_lines.append(f"- Celebratory Context (for mood/styling, do not add extra text unless requested): {gift_message}")

    variation_hint = (
        f" Create a fresh decorative arrangement (variation #{variation + 1}) while still following every specification above."
        if variation > 0
        else ""
    )

    prompt_text = (
        "Generate a single realistic, high-resolution professional bakery studio photograph of one custom cake "
        "displayed on a clean porcelain cake stand against a soft, bright pastel bakery backdrop with natural lighting. "
        "Follow EVERY customer specification below strictly and accurately:\n"
        + "\n".join(spec_lines)
        + "\n\nRules:\n"
        "- Match the exact number of tiers and frosting texture requested.\n"
        "- If a dedication text is provided, pipe or place that exact text neatly on the cake or cake board with accurate spelling.\n"
        "- If customer reference image(s) are attached, closely draw visual inspiration from their design style while applying all specifications above.\n"
        "- Show ONE complete cake centered in frame. No collages, no split views, no watermarks, no UI overlays, and no random extra text."
        + variation_hint
    )

    parts: list[dict[str, Any]] = [{"text": prompt_text}]
    raw_refs = data.get("referenceImages")
    if isinstance(raw_refs, list):
        attached = 0
        for ref in raw_refs:
            if attached >= 3:
                break
            data_url = ref.get("dataUrl") if isinstance(ref, dict) else (ref if isinstance(ref, str) else "")
            if not isinstance(data_url, str) or not data_url.startswith("data:image/"):
                continue
            match = re.match(r"^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$", data_url)
            if not match:
                continue
            mime_type = match.group(1)
            b64_payload = re.sub(r"\s+", "", match.group(2))
            if len(b64_payload) > 2_200_000:
                continue
            parts.append({
                "inlineData": {
                    "mimeType": mime_type,
                    "data": b64_payload,
                }
            })
            attached += 1

    primary_model = os.environ.get("GEMINI_IMAGE_MODEL", "").strip() or "gemini-3-pro-image-preview"
    candidate_models = [primary_model]
    if primary_model != "gemini-2.5-flash-image":
        candidate_models.append("gemini-2.5-flash-image")

    last_error = "Could not generate cake preview right now. You can still submit your custom cake request."
    last_status = 502
    for model_name in candidate_models:
        try:
            mime, b64_img = _call_gemini_image_api(api_key, model_name, parts)
            return jsonify({
                "imageDataUrl": f"data:{mime};base64,{b64_img}",
                "model": model_name,
            })
        except urllib.error.HTTPError as http_err:
            err_body = ""
            try:
                err_body = http_err.read().decode("utf-8", errors="ignore")[:300]
            except Exception:
                pass
            logger.warning("Gemini image model %s returned HTTP %s: %s", model_name, http_err.code, err_body)
            if http_err.code == 429:
                last_error = "Preview generation is busy right now. You can still submit your custom cake request."
                last_status = 429
            else:
                last_error = "Preview generation is temporarily unavailable. You can still submit your custom cake request."
                last_status = 502
            if http_err.code in {400, 403, 404, 429} and model_name != candidate_models[-1]:
                continue
            break
        except Exception as err:
            logger.warning("Gemini image model %s failed: %s", model_name, err)
            last_error = "Preview generation is temporarily unavailable. You can still submit your custom cake request."
            last_status = 502
            if model_name != candidate_models[-1]:
                continue
            break

    return _json_error(last_error, last_status)


@api.post("/public/custom-cake-requests")
@_authenticated({"customer"})
def create_public_custom_cake_request():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    required = (
        "branchId", "contactName", "contactPhone", "occasion", "theme", "structureType", "size",
        "flavor", "baseFrosting", "requestedDate", "fulfillmentMethod",
    )
    if any(data.get(field) in (None, "") for field in required):
        return _json_error("Required cake request details are missing", 400)
    branch_id = data["branchId"]
    if isinstance(branch_id, bool) or not isinstance(branch_id, int) or branch_id < 1:
        return _json_error("branchId must be a positive integer", 400)
    try:
        requested_date = datetime.combine(
            date.fromisoformat(data["requestedDate"]),
            datetime.min.time(),
        )
    except (TypeError, ValueError):
        return _json_error("requestedDate must be an ISO date", 400)
    fields = {
        "branchId", "contactName", "contactPhone", "contactEmail", "occasion", "theme",
        "structureType", "size", "sizePrice", "tierDimensions", "layers", "layersCount", "tiers", "tiersCount",
        "flavor", "baseFrosting", "outerFinish", "addOns", "stepNotes", "dedication",
        "requestedDate", "requestedTime", "fulfillmentMethod", "deliveryAddress",
        "isForSomeoneElse", "recipientName", "recipientContact", "recipientAddress", "giftMessage",
        "notes", "paymentMethod", "referenceImages",
    }
    if set(data) - fields:
        return _json_error("Unsupported custom cake request fields", 400)
    payment_method = str(data.get("paymentMethod") or "").strip()[:64] or None
    raw_reference_images = data.get("referenceImages", [])
    if not isinstance(raw_reference_images, list) or len(raw_reference_images) > 3:
        return _json_error("Choose no more than 3 reference images", 400)
    reference_images = []
    allowed_image_types = {"image/jpeg", "image/png", "image/webp"}
    image_signatures = {
        "image/jpeg": lambda image: image.startswith(b"\xff\xd8\xff"),
        "image/png": lambda image: image.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/webp": lambda image: image.startswith(b"RIFF") and image[8:12] == b"WEBP",
    }
    for image in raw_reference_images:
        if not isinstance(image, dict) or set(image) != {"fileName", "contentType", "imageData"}:
            return _json_error("Each reference image needs a file name, type, and image data", 400)
        file_name = image.get("fileName")
        content_type = image.get("contentType")
        encoded_image = image.get("imageData")
        if not isinstance(file_name, str) or not isinstance(content_type, str) or not isinstance(encoded_image, str):
            return _json_error("Reference image details are invalid", 400)
        file_name = file_name.replace("\\", "/").rsplit("/", 1)[-1].strip()
        if not file_name or len(file_name) > 160:
            return _json_error("Reference image file names must be 1 to 160 characters", 400)
        if content_type not in allowed_image_types:
            return _json_error("Reference images must be JPG, PNG, or WebP", 400)
        try:
            image_bytes = base64.b64decode(encoded_image, validate=True)
        except (binascii.Error, ValueError):
            return _json_error("Reference image data is invalid", 400)
        if not image_bytes or len(image_bytes) > 512 * 1024:
            return _json_error("Each reference image must be no larger than 512 KB", 400)
        if not image_signatures[content_type](image_bytes):
            return _json_error("Reference image data does not match its file type", 400)
        reference_images.append({
            "fileName": file_name,
            "contentType": content_type,
            "imageData": encoded_image,
        })
    structure_type = str(data.get("structureType") or "Tier").strip()[:40] or "Tier"
    is_layer_mode = structure_type.lower() == "layer"
    base_frosting = str(data.get("baseFrosting") or "Standard").strip()[:160] or "Standard"
    outer_finish = str(data.get("outerFinish") or "").strip()[:160] or None
    raw_add_ons = data.get("addOns")
    if isinstance(raw_add_ons, list):
        add_ons_list = [str(item or "").strip()[:120] for item in raw_add_ons if str(item or "").strip()]
    elif isinstance(raw_add_ons, str) and raw_add_ons.strip():
        add_ons_list = [part.strip()[:120] for part in raw_add_ons.split(",") if part.strip()]
    else:
        add_ons_list = []
    raw_step_notes = data.get("stepNotes")
    step_notes = raw_step_notes if isinstance(raw_step_notes, dict) and raw_step_notes else None

    record_data = {**data, "branchId": branch_id, "requestedDate": requested_date}
    record_data.pop("referenceImages", None)
    record_data["structureType"] = structure_type
    record_data["baseFrosting"] = base_frosting
    record_data["outerFinish"] = outer_finish
    record_data["addOns"] = ", ".join(add_ons_list) if add_ons_list else None
    record_data["stepNotes"] = Json(step_notes) if step_notes else None
    record_data["preferredPaymentMethod"] = payment_method
    record_data.pop("paymentMethod", None)
    identity = _current_identity()
    record_data["customerId"] = identity["id"]

    async def create_request(client: Prisma):
        branch = await client.branch.find_unique(where={"id": branch_id})
        if branch is None or not branch.isActive:
            raise ValueError("Selected branch is unavailable")
        all_active_options = await client.customizationoption.find_many(
            where={"isActive": True}
        )
        def _match_option(field_names: tuple[str, ...], submitted_val: Any):
            needle = str(submitted_val or "").strip().lower()
            if not needle:
                return None
            lowered_fields = {f.lower() for f in field_names}
            step_opts = [
                opt for opt in all_active_options
                if str(opt.field or "").strip().lower() in lowered_fields
            ]
            if not step_opts:
                return None
            return next(
                (
                    opt for opt in step_opts
                    if str(opt.value or "").strip().lower() == needle
                    or str(opt.displayName or "").strip().lower() == needle
                ),
                None,
            )

        occasion_opt = _match_option(("occasion",), data.get("occasion"))
        theme_opt = _match_option(("theme",), data.get("theme"))
        layers_opt = _match_option(("layers",), data.get("layers")) if is_layer_mode else None
        tiers_opt = _match_option(("tiers",), data.get("tiers")) if not is_layer_mode else None
        flavor_opt = _match_option(("flavor",), data.get("flavor"))
        frosting_opt = _match_option(("base_frosting", "frosting"), base_frosting)
        outer_finish_opt = _match_option(("outer_finish",), outer_finish)
        add_on_opts = [
            opt for opt in (_match_option(("add_ons", "addons"), item) for item in add_ons_list)
            if opt is not None
        ]
        fulfillment_opt = next(
            (
                opt for opt in all_active_options
                if str(opt.field or "").lower() == "fulfillment"
                and str(opt.value or "").strip().lower() == str(data.get("fulfillmentMethod") or "").strip().lower()
            ),
            None,
        )
        matched_price_opts = [
            o for o in (occasion_opt, theme_opt, layers_opt, tiers_opt, flavor_opt, frosting_opt, outer_finish_opt, *add_on_opts)
            if o is not None
        ]
        height_rate_opt = next(
            (
                opt for opt in all_active_options
                if "per inch height" in str(opt.displayName or opt.value or "").lower()
            ),
            None,
        )
        width_rate_opt = next(
            (
                opt for opt in all_active_options
                if "per inch width" in str(opt.displayName or opt.value or "").lower()
            ),
            None,
        )
        height_rate = Decimal(str(height_rate_opt.price or 0)) if height_rate_opt else Decimal("0.00")
        width_rate = Decimal(str(width_rate_opt.price or 0)) if width_rate_opt else Decimal("0.00")
        raw_tier_dims = data.get("tierDimensions")
        computed_size_price = Decimal("0.00")
        if isinstance(raw_tier_dims, list) and "baker decides" not in str(data.get("size") or "").lower():
            if is_layer_mode:
                shared_width_charged = False
                for dim in raw_tier_dims[:6]:
                    if not isinstance(dim, dict):
                        continue
                    raw_h = dim.get("height")
                    if raw_h not in (None, ""):
                        try:
                            val_h = Decimal(str(raw_h))
                            if val_h.is_finite() and val_h > 0:
                                computed_size_price += min(val_h, Decimal("100")) * height_rate
                        except (TypeError, ValueError, InvalidOperation):
                            pass
                    if not shared_width_charged:
                        raw_w = dim.get("width")
                        if raw_w not in (None, ""):
                            try:
                                val_w = Decimal(str(raw_w))
                                if val_w.is_finite() and val_w > 0:
                                    computed_size_price += min(val_w, Decimal("100")) * width_rate
                                    shared_width_charged = True
                            except (TypeError, ValueError, InvalidOperation):
                                pass
            else:
                for dim in raw_tier_dims[:6]:
                    if not isinstance(dim, dict):
                        continue
                    for dim_key, rate in (("height", height_rate), ("width", width_rate)):
                        raw_val = dim.get(dim_key)
                        if raw_val in (None, ""):
                            continue
                        try:
                            val_dec = Decimal(str(raw_val))
                        except (TypeError, ValueError, InvalidOperation):
                            continue
                        if val_dec.is_finite() and val_dec > 0:
                            computed_size_price += min(val_dec, Decimal("100")) * rate
        record_data["sizePrice"] = computed_size_price.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        record_data["selectionBasePrice"] = (
            sum((Decimal(str(o.price or 0)) for o in matched_price_opts), Decimal("0.00"))
            + record_data["sizePrice"]
        ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        record_data["layers"] = str(data.get("layers") or "").strip() or None if is_layer_mode else None
        record_data["layersCount"] = (int(layers_opt.count) if (layers_opt and layers_opt.count) else max(1, int(data.get("layersCount") or 1))) if is_layer_mode else None
        record_data["tiers"] = str(data.get("tiers") or "").strip() or None if not is_layer_mode else None
        record_data["tiersCount"] = (int(tiers_opt.count) if (tiers_opt and tiers_opt.count) else max(1, int(data.get("tiersCount") or 1))) if not is_layer_mode else None
        record_data["fulfillmentFee"] = Decimal(str(fulfillment_opt.fee or 0)) if fulfillment_opt else Decimal("0.00")
        record_data["preferredPaymentMethod"] = payment_method
        is_for_someone_else = bool(data.get("isForSomeoneElse", False))
        record_data["isForSomeoneElse"] = is_for_someone_else
        for opt_field in ("requestedTime", "deliveryAddress", "giftMessage"):
            v = data.get(opt_field)
            if isinstance(v, str) and v.strip():
                record_data[opt_field] = v.strip()
        if is_for_someone_else:
            for opt_field in ("recipientName", "recipientContact", "recipientAddress"):
                v = data.get(opt_field)
                if isinstance(v, str) and v.strip():
                    record_data[opt_field] = v.strip()
        if "tierDimensions" in record_data:
            raw_td = record_data.get("tierDimensions")
            record_data["tierDimensions"] = Json(raw_td) if raw_td is not None else None
        record_data["requestNumber"] = secrets.token_urlsafe(18)
        is_customer_requester = bool(identity and identity.get("role") == "customer")
        active_promos = (
            await client.promotion.find_many(where={"isActive": True})
            if is_customer_requester
            else []
        )
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            cake_request = await transaction.customcakerequest.create(data=_prepare_model_data(
                "customcakerequest",
                record_data,
                creating=True,
            ))
            for image in reference_images:
                await transaction.customcakereferenceimage.create(data={
                    "requestId": cake_request.id,
                    "storageKey": f"custom-cake-reference/{cake_request.id}/{secrets.token_urlsafe(18)}",
                    "fileName": image["fileName"],
                    "contentType": image["contentType"],
                    "imageData": image["imageData"],
                })
            order = None
            if is_customer_requester:
                subtotal = record_data["selectionBasePrice"] + record_data["fulfillmentFee"]
                now_utc = datetime.now(timezone.utc)
                discount_amount = _compute_best_promo_discount(
                    active_promos,
                    subtotal,
                    [str(data.get("occasion") or "").strip(), "Custom Cake", "Custom Cakes"],
                    now_utc,
                )
                total = max(Decimal("0.00"), (subtotal - discount_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                order_data = {
                    "orderNumber": f"W-{secrets.token_hex(3).upper()}",
                    "referenceNumber": cake_request.requestNumber,
                    "orderType": "custom-cake",
                    "customerId": identity["id"],
                    "branchId": branch_id,
                    "status": "pending",
                    "productionStatus": "Preparing",
                    "deliveryDate": requested_date,
                    "deliveryTime": record_data.get("requestedTime"),
                    "deliveryAddress": record_data.get("deliveryAddress"),
                    "isPickup": "pickup" in str(data["fulfillmentMethod"]).lower(),
                    "isForSomeoneElse": is_for_someone_else,
                    "recipientName": record_data.get("recipientName"),
                    "recipientPhone": record_data.get("recipientContact"),
                    "recipientAddress": record_data.get("recipientAddress"),
                    "giftMessage": record_data.get("giftMessage"),
                    "subtotal": subtotal,
                    "discountAmount": discount_amount,
                    "totalAmount": total,
                    "paymentStatus": "unpaid",
                    "paymentMethod": payment_method,
                    "specialInstructions": data.get("notes"),
                    "channel": "web",
                }
                order = await transaction.order.create(data=_prepare_model_data(
                    "order",
                    order_data,
                    creating=True,
                ))
                await transaction.orderitem.create(data=_prepare_model_data(
                    "orderitem",
                    {
                        "orderId": order.id,
                        "customCakeRequestId": cake_request.id,
                        "quantity": 1,
                        "pricePerUnit": subtotal,
                        "subtotal": subtotal,
                        "customizations": json.dumps({
                            "requestNumber": cake_request.requestNumber,
                            "occasion": cake_request.occasion,
                            "size": cake_request.size,
                            "layers": cake_request.layers,
                            "tiers": cake_request.tiers,
                            "flavor": cake_request.flavor,
                            "frosting": cake_request.frosting,
                            "theme": cake_request.theme,
                            "color": cake_request.color,
                        }),
                    },
                    creating=True,
                ))
                await transaction.customer.update(
                    where={"id": identity["id"]},
                    data={
                        "orderCount": {"increment": 1},
                        "totalSpent": {"increment": total},
                        "lastOrderDate": datetime.now(timezone.utc),
                    },
                )
            return cake_request, order

    try:
        cake_request, order = _db(create_request)
        return jsonify({"item": _serialize(cake_request), "order": _serialize(order) if order else None}), 201
    except ValueError as error:
        return _json_error(str(error), 400)
    except Exception:
        logger.exception("Could not create public custom cake request")
        return _json_error("Could not submit cake request; verify its details", 400)


@api.patch("/customer/profile")
@_authenticated({"customer"})
def update_customer_profile():
    data = request.get_json(silent=True)
    editable = {"name", "phone", "birthday", "address", "city", "postalCode", "preferredContactMethod", "specialRequests", "preferences"}
    if not isinstance(data, dict) or set(data) - editable:
        return _json_error("A valid profile object is required", 400)
    identity = _current_identity()

    async def update_profile(client: Prisma):
        prepared_data = _prepare_model_data(
            "customer",
            data,
            creating=False,
        )
        return await client.customer.update(
            where={"id": identity["id"]},
            data=prepared_data,
        )

    try:
        customer = _db(update_profile)
    except Exception:
        logger.exception("Could not update customer profile")
        return _json_error("Could not update customer profile", 400)
    result = _serialize(customer)
    _strip_customer_secrets(result)
    return jsonify({"profile": result})


_BRANCH_GEOFENCE_TABLE_READY = False


async def _ensure_branch_geofence_table(client: Prisma) -> None:
    global _BRANCH_GEOFENCE_TABLE_READY
    if _BRANCH_GEOFENCE_TABLE_READY:
        return
    await client.execute_raw(
        'CREATE TABLE IF NOT EXISTS "BranchGeofence" ('
        '"adminId" INTEGER PRIMARY KEY, '
        '"label" TEXT, '
        '"latitude" DOUBLE PRECISION NOT NULL, '
        '"longitude" DOUBLE PRECISION NOT NULL, '
        '"radiusMeters" INTEGER NOT NULL DEFAULT 250, '
        '"enforced" BOOLEAN NOT NULL DEFAULT TRUE, '
        '"updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()'
        ')'
    )
    _BRANCH_GEOFENCE_TABLE_READY = True


async def _get_admin_geofence(client: Prisma, admin_id: int) -> dict[str, Any] | None:
    await _ensure_branch_geofence_table(client)
    rows = await client.query_raw(
        'SELECT "adminId", "label", "latitude", "longitude", "radiusMeters", "enforced", "updatedAt" '
        'FROM "BranchGeofence" WHERE "adminId" = $1 LIMIT 1',
        int(admin_id),
    )
    if not rows:
        return None
    r = rows[0]
    return {
        "adminId": int(r["adminId"]),
        "label": r.get("label") or "",
        "latitude": float(r["latitude"]),
        "longitude": float(r["longitude"]),
        "radiusMeters": int(r.get("radiusMeters") or 250),
        "enforced": bool(r.get("enforced", True)),
        "updatedAt": r.get("updatedAt"),
    }


async def _get_all_admin_geofences(client: Prisma) -> dict[int, dict[str, Any]]:
    await _ensure_branch_geofence_table(client)
    rows = await client.query_raw(
        'SELECT "adminId", "label", "latitude", "longitude", "radiusMeters", "enforced", "updatedAt" '
        'FROM "BranchGeofence"'
    )
    return {
        int(r["adminId"]): {
            "adminId": int(r["adminId"]),
            "label": r.get("label") or "",
            "latitude": float(r["latitude"]),
            "longitude": float(r["longitude"]),
            "radiusMeters": int(r.get("radiusMeters") or 250),
            "enforced": bool(r.get("enforced", True)),
            "updatedAt": r.get("updatedAt"),
        }
        for r in (rows or [])
        if r.get("adminId") is not None
    }


def _extract_login_location(data: dict[str, Any]) -> dict[str, Any]:
    client_ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
    raw_loc = data.get("location") if isinstance(data.get("location"), dict) else {}
    lat = raw_loc.get("latitude")
    lng = raw_loc.get("longitude")
    acc = raw_loc.get("accuracy")
    parsed_lat = None
    parsed_lng = None
    try:
        if lat is not None and lng is not None:
            f_lat = float(lat)
            f_lng = float(lng)
            if -90.0 <= f_lat <= 90.0 and -180.0 <= f_lng <= 180.0 and math.isfinite(f_lat) and math.isfinite(f_lng):
                parsed_lat = round(f_lat, 6)
                parsed_lng = round(f_lng, 6)
    except (TypeError, ValueError):
        pass
    location_text = (
        f"{parsed_lat:.5f}, {parsed_lng:.5f}"
        if parsed_lat is not None and parsed_lng is not None
        else (f"IP: {client_ip}" if client_ip else "Location unavailable")
    )
    return {
        "latitude": parsed_lat,
        "longitude": parsed_lng,
        "accuracy": int(round(float(acc))) if isinstance(acc, (int, float)) and math.isfinite(float(acc)) else None,
        "ipAddress": client_ip,
        "location": location_text,
    }


@api.route("/admin/branch-admins/<int:admin_id>/geofence", methods=["GET", "PUT", "DELETE"])
def manage_branch_admin_geofence(admin_id: int):
    identity, permission_error = _require_super_admin()
    if permission_error:
        return permission_error
    if request.method == "GET":
        try:
            fence = _db(lambda c: _get_admin_geofence(c, admin_id))
        except Exception:
            logger.exception("Could not load geofence for admin %s", admin_id)
            return _json_error("Could not load branch admin location", 500)
        return jsonify({"geofence": _serialize(fence)})

    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error

    if request.method == "DELETE":
        try:
            async def clear_fence(client: Prisma):
                await _ensure_branch_geofence_table(client)
                await client.execute_raw('DELETE FROM "BranchGeofence" WHERE "adminId" = $1', int(admin_id))
            _db(clear_fence)
        except Exception:
            logger.exception("Could not delete geofence for admin %s", admin_id)
            return _json_error("Could not clear branch admin location", 500)
        return jsonify({"deleted": True})

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)
    try:
        lat = float(data.get("latitude"))
        lng = float(data.get("longitude"))
    except (TypeError, ValueError):
        return _json_error("Valid latitude and longitude are required", 400)
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0 and math.isfinite(lat) and math.isfinite(lng)):
        return _json_error("Latitude must be between -90 and 90, and longitude between -180 and 180", 400)
    try:
        radius = int(data.get("radiusMeters", 100))
    except (TypeError, ValueError):
        return _json_error("radiusMeters must be an integer", 400)
    if radius < 20 or radius > 1000:
        return _json_error("Allowed radius must be between 20 and 1,000 meters", 400)
    label = str(data.get("label") or "").strip()[:120]
    enforced = bool(data.get("enforced", True))

    try:
        async def save_fence(client: Prisma):
            admin_acc = await client.admin.find_unique(where={"id": admin_id})
            if admin_acc is None:
                return None
            await _ensure_branch_geofence_table(client)
            await client.execute_raw(
                'INSERT INTO "BranchGeofence" ("adminId", "label", "latitude", "longitude", "radiusMeters", "enforced", "updatedAt") '
                'VALUES ($1, $2, $3, $4, $5, $6, NOW()) '
                'ON CONFLICT ("adminId") DO UPDATE SET '
                '"label" = EXCLUDED."label", '
                '"latitude" = EXCLUDED."latitude", '
                '"longitude" = EXCLUDED."longitude", '
                '"radiusMeters" = EXCLUDED."radiusMeters", '
                '"enforced" = EXCLUDED."enforced", '
                '"updatedAt" = NOW()',
                int(admin_id),
                label,
                lat,
                lng,
                radius,
                enforced,
            )
            return await _get_admin_geofence(client, admin_id)
        saved = _db(save_fence)
    except Exception:
        logger.exception("Could not save geofence for admin %s", admin_id)
        return _json_error("Could not save branch admin location", 500)
    if saved is None:
        return _json_error("Branch admin account not found", 404)
    return jsonify({"geofence": _serialize(saved)})


@api.route("/admin/branch-admins", methods=["GET", "POST"])
def manage_branch_admins():
    identity, permission_error = _require_super_admin()
    if permission_error:
        return permission_error

    if request.method == "GET":
        async def load_admins(client: Prisma):
            accounts, branches, staff_members, geofences = await asyncio.gather(
                client.admin.find_many(order={"id": "asc"}),
                client.branch.find_many(),
                client.staffmember.find_many(),
                _get_all_admin_geofences(client),
            )
            branch_map = {b.id: b for b in branches}
            staff_by_email = {
                (s.email or "").strip().lower(): s
                for s in staff_members
                if s.email
            }
            items = []
            for account in accounts:
                email = (account.email or "").strip().lower()
                staff = staff_by_email.get(email)
                branch = branch_map.get(account.assignedBranchId)
                items.append({
                    "id": account.id,
                    "email": account.email,
                    "name": staff.name if staff else account.email,
                    "phone": staff.phone if staff else "",
                    "role": staff.role if staff else "Branch Manager",
                    "branchId": account.assignedBranchId,
                    "branchName": branch.name if branch else "Assigned Branch",
                    "status": "Active" if account.isActive else "Inactive",
                    "mustChangePassword": account.mustChangePassword,
                    "lastLogin": account.lastLogin,
                    "geofence": geofences.get(account.id),
                })
            return items

        try:
            items = _db(load_admins)
        except Exception:
            logger.exception("Could not load branch admin accounts")
            return _json_error("Could not load branch admin accounts", 500)
        return jsonify({"items": _serialize(items)})

    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)

    first_name = str(data.get("firstName") or "").strip()
    last_name = str(data.get("lastName") or "").strip()
    email = str(data.get("email") or "").strip().lower()
    phone = str(data.get("phone") or "").strip()
    role_title = str(data.get("role") or "Branch Manager").strip() or "Branch Manager"
    branch_ref = data.get("branchId") or data.get("branchName")
    status_value = str(data.get("status") or "Active").strip()
    password = data.get("password")

    if not first_name or not last_name or not email or not phone:
        return _json_error("First name, last name, email, and contact number are required", 400)
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        return _json_error("A valid email address is required", 400)
    if not isinstance(password, str) or not 12 <= len(password) <= 128:
        return _json_error("Temporary password must be between 12 and 128 characters", 400)

    full_name = f"{first_name} {last_name}".strip()
    is_active = status_value.lower() == "active"

    async def save_branch_admin(client: Prisma):
        async with client.tx(max_wait=10_000, timeout=30_000) as transaction:
            branch = None
            if isinstance(branch_ref, int):
                branch = await transaction.branch.find_unique(where={"id": branch_ref})
            elif isinstance(branch_ref, str) and branch_ref.strip():
                branches = await transaction.branch.find_many()
                target = branch_ref.strip().lower()
                branch = next(
                    (b for b in branches if b.name.lower() == target or target in b.name.lower()),
                    None,
                )
            if branch is None:
                raise ValueError("Selected branch was not found")

            if (
                await transaction.customer.find_unique(where={"email": email}) is not None
                or await transaction.superadmin.find_unique(where={"email": email}) is not None
            ):
                raise AdminAccountConflict("This email is already used by another account role")

            existing_staff = await transaction.staffmember.find_first(where={"email": email})
            if existing_staff is None:
                staff_id = f"STAFF-{secrets.token_hex(4).upper()}"
                await transaction.staffmember.create(data={
                    "id": staff_id,
                    "branchId": branch.id,
                    "name": full_name,
                    "role": role_title,
                    "phone": phone,
                    "email": email,
                    "status": "Active" if is_active else "Inactive",
                })
            else:
                await transaction.staffmember.update(
                    where={"id": existing_staff.id},
                    data={
                        "branchId": branch.id,
                        "name": full_name,
                        "role": role_title,
                        "phone": phone,
                        "status": "Active" if is_active else "Inactive",
                    },
                )

            existing_admin = await transaction.admin.find_unique(where={"email": email})
            admin_payload = {
                "password": generate_password_hash(password),
                "permissions": [
                    "manage_orders",
                    "manage_inventory",
                    "view_customers",
                    "view_reports",
                ],
                "assignedBranchId": branch.id,
                "isActive": is_active,
                "mustChangePassword": False,
            }
            if existing_admin is None:
                account = await transaction.admin.create(data={"email": email, **admin_payload})
                action = "branch_admin_created"
            else:
                account = await transaction.admin.update(
                    where={"id": existing_admin.id},
                    data=admin_payload,
                )
                action = "branch_admin_updated"

            await _write_audit_log(
                transaction,
                identity,
                action,
                "Admin",
                account.id,
                branch.id,
                {"email": email, "branchName": branch.name, "role": role_title, "isActive": is_active},
            )
            return {
                "id": account.id,
                "email": account.email,
                "name": full_name,
                "phone": phone,
                "role": role_title,
                "branchId": branch.id,
                "branchName": branch.name,
                "status": "Active" if account.isActive else "Inactive",
                "mustChangePassword": account.mustChangePassword,
            }

    try:
        item = _db(save_branch_admin)
    except AdminAccountConflict as exc:
        return _json_error(str(exc), 409)
    except ValueError as exc:
        return _json_error(str(exc), 400)
    except Exception:
        logger.exception("Could not save branch admin account")
        return _json_error("Could not save branch admin account", 500)
    return jsonify({"item": _serialize(item)}), 201



# =============================================================================
# SYSTEM SETTINGS, TRUSTED DEVICES, MFA VERIFY & LOGIN/LOGOUT SESSION AUDIT
# =============================================================================

_ALLOWED_CURRENCIES = {
    "PHP (₱)",
    "USD ($)",
    "EUR (€)",
    "SGD (S$)",
    "JPY (¥)",
}
_ALLOWED_TIMEZONES = {
    "Asia/Manila",
    "UTC",
    "Asia/Singapore",
    "Asia/Tokyo",
    "America/Los_Angeles",
    "America/New_York",
    "Europe/London",
}
_ALLOWED_MFA_ROLES = {"super_admin", "admin", "customer"}
_ALLOWED_TIMEOUTS = {15, 30, 60}


def _default_system_settings() -> dict[str, Any]:
    return {
        "businessName": "Angeliz Cakes",
        "currency": "PHP (₱)",
        "timezone": "Asia/Manila",
        "mfaRoles": [],
        "sessionTimeoutMinutes": 30,
    }


def _get_system_settings_row() -> dict[str, Any]:
    async def fetch_settings(client: Prisma):
        await client.execute_raw(
            'CREATE TABLE IF NOT EXISTS "SystemSetting" ('
            '"id" INTEGER PRIMARY KEY DEFAULT 1, '
            '"businessName" TEXT NOT NULL DEFAULT \'Angeliz Cakes\', '
            '"currency" TEXT NOT NULL DEFAULT \'PHP (₱)\', '
            '"timezone" TEXT NOT NULL DEFAULT \'Asia/Manila\', '
            '"mfaRoles" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[], '
            '"sessionTimeoutMinutes" INTEGER NOT NULL DEFAULT 30, '
            '"updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()'
            ')'
        )
        await client.execute_raw(
            'CREATE TABLE IF NOT EXISTS "TrustedDevice" ('
            '"id" SERIAL PRIMARY KEY, '
            '"superAdminId" INTEGER NOT NULL, '
            '"deviceTokenHash" TEXT NOT NULL UNIQUE, '
            '"deviceName" TEXT NOT NULL, '
            '"userAgent" TEXT, '
            '"ipAddress" TEXT, '
            '"lastUsedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(), '
            '"createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()'
            ')'
        )
        rows = await client.query_raw(
            'SELECT "businessName", "currency", "timezone", "mfaRoles", "sessionTimeoutMinutes" '
            'FROM "SystemSetting" WHERE "id" = 1 LIMIT 1'
        )
        if not rows:
            return _default_system_settings()
        row = rows[0]
        return {
            "businessName": row.get("businessName") or "Angeliz Cakes",
            "currency": row.get("currency") or "PHP (₱)",
            "timezone": row.get("timezone") or "Asia/Manila",
            "mfaRoles": list(row.get("mfaRoles") or []),
            "sessionTimeoutMinutes": int(row.get("sessionTimeoutMinutes") or 30),
        }

    return _db(fetch_settings)


@api.get("/system-settings")
def get_public_system_settings():
    try:
        settings = _get_system_settings_row()
    except Exception:
        logger.exception("Could not load system settings")
        return _json_error("Could not load system settings", 500)
    return jsonify({"settings": settings})


@api.patch("/admin/system-settings")
def update_admin_system_settings():
    identity, permission_error = _require_super_admin()
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _json_error("A JSON object is required", 400)

    current = _get_system_settings_row()
    business_name = str(data.get("businessName", current["businessName"]) or "").strip() or "Angeliz Cakes"
    currency = str(data.get("currency", current["currency"]) or "").strip()
    timezone_val = str(data.get("timezone", current["timezone"]) or "").strip()
    if currency not in _ALLOWED_CURRENCIES:
        return _json_error("Unsupported currency selection", 400)
    if timezone_val not in _ALLOWED_TIMEZONES:
        return _json_error("Unsupported timezone selection", 400)

    raw_mfa = data.get("mfaRoles", current["mfaRoles"])
    if not isinstance(raw_mfa, list) or any(r not in _ALLOWED_MFA_ROLES for r in raw_mfa):
        return _json_error("Invalid MFA role selection", 400)
    mfa_roles = sorted(set(raw_mfa))

    try:
        timeout_mins = int(data.get("sessionTimeoutMinutes", current["sessionTimeoutMinutes"]))
    except (TypeError, ValueError):
        return _json_error("Invalid session timeout", 400)
    if timeout_mins not in _ALLOWED_TIMEOUTS:
        return _json_error("Session timeout must be 15, 30, or 60 minutes", 400)

    async def save_settings(client: Prisma):
        await client.execute_raw(
            'INSERT INTO "SystemSetting" ("id", "businessName", "currency", "timezone", "mfaRoles", "sessionTimeoutMinutes", "updatedAt") '
            'VALUES (1, $1, $2, $3, $4::text[], $5, NOW()) '
            'ON CONFLICT ("id") DO UPDATE SET '
            '"businessName" = EXCLUDED."businessName", '
            '"currency" = EXCLUDED."currency", '
            '"timezone" = EXCLUDED."timezone", '
            '"mfaRoles" = EXCLUDED."mfaRoles", '
            '"sessionTimeoutMinutes" = EXCLUDED."sessionTimeoutMinutes", '
            '"updatedAt" = NOW()',
            business_name[:120],
            currency,
            timezone_val,
            mfa_roles,
            timeout_mins,
        )
        await _write_audit_log(
            client,
            identity,
            "system_settings_updated",
            "SystemSetting",
            "1",
            None,
            {
                "businessName": business_name[:120],
                "currency": currency,
                "timezone": timezone_val,
                "mfaRoles": mfa_roles,
                "sessionTimeoutMinutes": timeout_mins,
            },
        )

    try:
        _db(save_settings)
    except Exception:
        logger.exception("Could not save system settings")
        return _json_error("Could not save system settings", 500)
    return jsonify({
        "settings": {
            "businessName": business_name[:120],
            "currency": currency,
            "timezone": timezone_val,
            "mfaRoles": mfa_roles,
            "sessionTimeoutMinutes": timeout_mins,
        }
    })


@api.post("/auth/mfa/verify")
def verify_mfa_login():
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    pending = session.get("pending_mfa")
    if not isinstance(pending, dict):
        return _json_error("No pending verification challenge. Please sign in again.", 400)
    mfa_email = str((pending.get("identity") or {}).get("email") or "").strip().lower()
    rate_limit_error = _check_auth_rate_limit(f"mfa:{mfa_email}")
    if rate_limit_error is not None:
        return rate_limit_error
    data = request.get_json(silent=True) or {}
    code = str(data.get("code") or "").strip()
    if not code:
        return _json_error("Verification code is required", 400)
    try:
        expires_at = datetime.fromisoformat(pending["expiresAt"])
    except Exception:
        session.pop("pending_mfa", None)
        return _json_error("Verification challenge expired. Please sign in again.", 400)
    if datetime.now().astimezone() > expires_at:
        session.pop("pending_mfa", None)
        return _json_error("Verification code expired. Please sign in again.", 400)
    if not check_password_hash(pending["codeHash"], code):
        _record_auth_failure(f"mfa:{mfa_email}")
        attempts = int(pending.get("attempts") or 0) + 1
        if attempts >= 5:
            session.pop("pending_mfa", None)
            return _json_error("Too many invalid verification attempts. Please sign in again.", 401)
        pending["attempts"] = attempts
        session["pending_mfa"] = pending
        return _json_error("Invalid verification code", 401)
    _clear_auth_failures(f"mfa:{mfa_email}")

    identity = pending["identity"]
    trust_device = bool(pending.get("trustDevice"))
    mark_email_verified = bool(pending.get("markEmailVerified"))
    mfa_login_loc = pending.get("loginLocation") if isinstance(pending.get("loginLocation"), dict) else _extract_login_location({})
    session.pop("pending_mfa", None)

    if mark_email_verified and identity.get("role") == "customer":
        try:
            async def mark_verified(client: Prisma):
                await client.customer.update(
                    where={"id": identity["id"]},
                    data={"emailVerified": True},
                )
            _db(mark_verified)
        except Exception:
            logger.exception("Could not mark customer %s emailVerified after signup MFA", identity.get("id"))

    raw_device_token = None
    if trust_device and identity.get("role") == "super_admin":
        raw_device_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_device_token.encode("utf-8")).hexdigest()
        ua = (request.user_agent.string or "Unknown browser")[:250]
        device_name = f"{request.user_agent.browser or 'Browser'} on {request.user_agent.platform or 'Device'}"
        try:
            async def save_trusted_device(client: Prisma):
                await client.execute_raw(
                    'INSERT INTO "TrustedDevice" ("superAdminId", "deviceTokenHash", "deviceName", "userAgent", "ipAddress", "lastUsedAt", "createdAt") '
                    'VALUES ($1, $2, $3, $4, $5, NOW(), NOW())',
                    identity["id"],
                    token_hash,
                    device_name[:120],
                    ua,
                    request.remote_addr or "",
                )
            _db(save_trusted_device)
        except Exception:
            logger.exception("Could not save trusted device")
            raw_device_token = None

    try:
        async def log_mfa_login(client: Prisma):
            await _write_audit_log(
                client,
                identity,
                "login_success",
                "Session",
                str(identity.get("id", "0")),
                identity.get("branchId"),
                {
                    "accountName": identity.get("name") or identity.get("email", ""),
                    "email": identity.get("email", ""),
                    "role": identity.get("role", ""),
                    "result": "Successful (MFA)",
                    "device": (request.user_agent.string or "Unknown device")[:200],
                    "location": mfa_login_loc.get("location") or "",
                    "latitude": mfa_login_loc.get("latitude"),
                    "longitude": mfa_login_loc.get("longitude"),
                    "ipAddress": mfa_login_loc.get("ipAddress") or "",
                },
            )
        _db(log_mfa_login)
    except Exception:
        logger.exception("Could not log MFA login audit")

    response = _login_result(identity)
    if raw_device_token:
        resp_obj = response[0] if isinstance(response, tuple) else response
        resp_obj.set_cookie(
            "angeliz_trusted_device",
            raw_device_token,
            max_age=90 * 24 * 3600,
            httponly=True,
            samesite="Lax",
            secure=os.getenv("APP_ENV", "").strip().lower() == "production",
        )
    return response


@api.get("/admin/trusted-devices")
def list_trusted_devices():
    identity, permission_error = _require_super_admin()
    if permission_error:
        return permission_error
    try:
        _get_system_settings_row()
        async def load_devices(client: Prisma):
            return await client.query_raw(
                'SELECT "id", "deviceName", "userAgent", "ipAddress", "lastUsedAt", "createdAt" '
                'FROM "TrustedDevice" WHERE "superAdminId" = $1 ORDER BY "lastUsedAt" DESC',
                identity["id"],
            )
        items = _db(load_devices)
    except Exception:
        logger.exception("Could not load trusted devices")
        return _json_error("Could not load trusted devices", 500)
    return jsonify({"items": _serialize(items)})


@api.delete("/admin/trusted-devices/<int:device_id>")
def delete_trusted_device(device_id: int):
    identity, permission_error = _require_super_admin()
    if permission_error:
        return permission_error
    csrf_error = _require_csrf()
    if csrf_error:
        return csrf_error
    try:
        async def remove_device(client: Prisma):
            await client.execute_raw(
                'DELETE FROM "TrustedDevice" WHERE "id" = $1 AND "superAdminId" = $2',
                device_id,
                identity["id"],
            )
        _db(remove_device)
    except Exception:
        logger.exception("Could not delete trusted device")
        return _json_error("Could not remove trusted device", 500)
    return jsonify({"deleted": True})


@api.get("/admin/login-history")
def list_login_history():
    identity, permission_error = _require_super_admin()
    if permission_error:
        return permission_error
    try:
        async def load_history(client: Prisma):
            return await client.auditlog.find_many(
                where={"entity": "Session"},
                order={"createdAt": "desc"},
                take=150,
            )
        rows = _db(load_history)
    except Exception:
        logger.exception("Could not load login/logout history")
        return _json_error("Could not load login/logout history", 500)

    items = []
    for row in rows:
        details = {}
        if row.details:
            try:
                details = json.loads(row.details)
            except Exception:
                details = {}
        items.append({
            "id": row.id,
            "action": row.action,
            "account": details.get("accountName") or row.changedBy,
            "email": details.get("email") or row.changedBy,
            "role": details.get("actorRole") or details.get("role") or "",
            "device": details.get("device") or details.get("userAgent") or "Browser",
            "location": details.get("location") or (f"IP: {details['ipAddress']}" if details.get("ipAddress") else "—"),
            "latitude": details.get("latitude"),
            "longitude": details.get("longitude"),
            "ipAddress": details.get("ipAddress") or "",
            "result": details.get("result") or (
                "Logged Out" if row.action == "logout"
                else "Failed" if row.action == "login_failed"
                else "Successful"
            ),
            "createdAt": row.createdAt,
        })
    return jsonify({"items": _serialize(items)})
