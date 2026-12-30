from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.validators import (
    validate_currency_value,
    validate_email_value,
    validate_hex_color_value,
)


class RegisterRequest(BaseModel):
    organization_name: str = Field(min_length=2, max_length=200)
    organization_slug: str | None = Field(default=None, max_length=100)
    base_currency: str = Field(default="USD", min_length=3, max_length=3)
    timezone: str = Field(default="UTC", max_length=64)
    full_name: str = Field(min_length=2, max_length=200)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: str) -> str:
        return validate_email_value(v, required=True) or ""

    @field_validator("base_currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: str) -> str:
        return validate_email_value(v, required=True) or ""


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=10)


class LogoutRequest(BaseModel):
    refresh_token: str | None = None


class OrganizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    legal_name: str | None
    slug: str
    tax_id: str | None
    timezone: str
    base_currency: str
    status: str
    settings_json: dict


class OrganizationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    legal_name: str | None = Field(default=None, max_length=250)
    tax_id: str | None = Field(default=None, max_length=80)
    timezone: str | None = Field(default=None, max_length=64)
    base_currency: str | None = Field(default=None, min_length=3, max_length=3)
    settings_json: dict | None = None

    @field_validator("base_currency")
    @classmethod
    def _val_currency(cls, v: str | None) -> str | None:
        return validate_currency_value(v, required=False)


class BrandingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    app_name: str
    company_name: str
    logo_url: str | None
    favicon_url: str | None
    primary_color: str
    accent_color: str
    login_headline: str
    footer_text: str
    support_email: str | None
    custom_domain: str | None


class BrandingUpdate(BaseModel):
    app_name: str | None = Field(default=None, min_length=1, max_length=120)
    company_name: str | None = Field(default=None, min_length=1, max_length=200)
    logo_url: str | None = Field(default=None, max_length=500)
    favicon_url: str | None = Field(default=None, max_length=500)
    primary_color: str | None = Field(default=None, max_length=16)
    accent_color: str | None = Field(default=None, max_length=16)
    login_headline: str | None = Field(default=None, max_length=250)
    footer_text: str | None = Field(default=None, max_length=250)
    support_email: str | None = Field(default=None, max_length=200)
    custom_domain: str | None = Field(default=None, max_length=255)

    @field_validator("support_email")
    @classmethod
    def _val_email(cls, v: str | None) -> str | None:
        return validate_email_value(v, required=False)

    @field_validator("primary_color", "accent_color")
    @classmethod
    def _val_color(cls, v: str | None) -> str | None:
        return validate_hex_color_value(v)


class BranchCreate(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=160)
    address: str | None = None
    city: str | None = None
    country: str | None = None
    is_headquarters: bool = False


class BranchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    code: str
    name: str
    address: str | None
    city: str | None
    country: str | None
    is_headquarters: bool
    status: str


class DepartmentCreate(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=160)
    parent_id: uuid.UUID | None = None
    branch_id: uuid.UUID | None = None


class DepartmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    code: str
    name: str
    parent_id: uuid.UUID | None
    branch_id: uuid.UUID | None
    status: str


class UserCreate(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    full_name: str = Field(min_length=2, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    role_ids: list[uuid.UUID] = Field(default_factory=list)
    branch_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: str) -> str:
        return validate_email_value(v, required=True) or ""


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=200)
    status: str | None = None
    role_ids: list[uuid.UUID] | None = None
    branch_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    status: str
    roles: list[str] = Field(default_factory=list)
    branch_id: uuid.UUID | None = None
    branch_name: str | None = None
    department_id: uuid.UUID | None = None
    department_name: str | None = None
    last_login_at: datetime | None = None


class RoleCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str | None = None
    permission_keys: list[str] = Field(default_factory=list)


class RoleOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    description: str | None
    is_system: bool
    permissions: list[str] = Field(default_factory=list)


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    actor_id: uuid.UUID | None
    action: str
    resource_type: str
    resource_id: str | None
    metadata_json: dict
    created_at: datetime


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    title: str
    body: str
    category: str
    is_read: bool
    created_at: datetime


class DocumentCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    file_name: str = Field(min_length=1, max_length=255)
    content_type: str = "application/octet-stream"
    storage_key: str = Field(min_length=1, max_length=500)
    entity_type: str | None = None
    entity_id: uuid.UUID | None = None


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    title: str
    file_name: str
    content_type: str
    storage_key: str
    entity_type: str | None
    entity_id: uuid.UUID | None
    uploaded_by: uuid.UUID | None
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut
    organization: OrganizationOut
    permissions: list[str]
