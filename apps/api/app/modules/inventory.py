from __future__ import annotations

import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import ForeignKey, Integer, String, Text, UniqueConstraint, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, MoneyType, QuantityType, TimestampMixin, new_uuid, to_money
from app.core.database import get_db
from app.core.errors import BusinessRuleError, NotFoundError
from app.core.validators import validate_currency_value
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions


class ProductCategory(Base, TimestampMixin):
    __tablename__ = "product_categories"
    __table_args__ = (UniqueConstraint("organization_id", "code", name="uq_prodcat_org_code"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)


class Product(Base, TimestampMixin):
    __tablename__ = "products"
    __table_args__ = (UniqueConstraint("organization_id", "sku", name="uq_product_org_sku"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("product_categories.id", ondelete="SET NULL"), nullable=True
    )
    default_vendor_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("vendors.id", ondelete="SET NULL"), nullable=True, index=True
    )
    sku: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category_name: Mapped[str] = mapped_column(String(80), default="Umum", nullable=False)
    unit_of_measure: Mapped[str] = mapped_column(String(32), default="pcs", nullable=False)
    min_stock: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    location: Mapped[str] = mapped_column(String(120), default="-", nullable=False)
    unit_cost: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    sale_price: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)


class Warehouse(Base, TimestampMixin):
    __tablename__ = "warehouses"
    __table_args__ = (UniqueConstraint("organization_id", "code", name="uq_warehouse_org_code"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("branches.id", ondelete="SET NULL"), nullable=True
    )
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    location: Mapped[str | None] = mapped_column(String(250), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)


class StockMovement(Base, TimestampMixin):
    """Append-only inventory movement ledger."""

    __tablename__ = "stock_movements"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("products.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    warehouse_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("warehouses.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    movement_type: Mapped[str] = mapped_column(String(32), nullable=False)  # in, out, adjustment
    quantity: Mapped[Decimal] = mapped_column(QuantityType, nullable=False)  # signed delta
    unit_cost: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    reference_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reference_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


# --- Cross-domain application contract ---


def ensure_default_warehouse(db: Session, organization_id: uuid.UUID) -> Warehouse:
    wh = db.scalar(
        select(Warehouse)
        .where(Warehouse.organization_id == organization_id)
        .order_by(Warehouse.created_at.asc())
        .limit(1)
    )
    if wh is None:
        wh = Warehouse(
            organization_id=organization_id,
            code="WH-MAIN",
            name="Gudang Utama",
            location="Kantor Pusat",
            status="active",
        )
        db.add(wh)
        db.flush()
    return wh


def get_stock_on_hand(
    db: Session, *, organization_id: uuid.UUID, product_id: uuid.UUID, warehouse_id: uuid.UUID | None = None
) -> Decimal:
    stmt = select(StockMovement.quantity).where(
        StockMovement.organization_id == organization_id,
        StockMovement.product_id == product_id,
    )
    if warehouse_id:
        stmt = stmt.where(StockMovement.warehouse_id == warehouse_id)
    return sum((to_money(q) for q in db.scalars(stmt).all()), Decimal("0.0000"))


def record_stock_movement(
    db: Session,
    *,
    organization_id: uuid.UUID,
    actor_id: uuid.UUID | None,
    product_id: uuid.UUID,
    warehouse_id: uuid.UUID,
    movement_type: str,
    quantity: Decimal,
    unit_cost: Decimal,
    reference_type: str | None = None,
    reference_id: str | uuid.UUID | None = None,
    reason: str | None = None,
) -> StockMovement:
    qty = to_money(quantity)
    if qty == 0:
        raise BusinessRuleError("Stock movement quantity cannot be zero.")
    if movement_type == "out" and qty > 0:
        qty = -qty
    if movement_type == "in" and qty < 0:
        raise BusinessRuleError("Inbound stock movement quantity must be positive.")

    on_hand = get_stock_on_hand(
        db, organization_id=organization_id, product_id=product_id, warehouse_id=warehouse_id
    )
    if on_hand + qty < 0:
        raise BusinessRuleError(
            f"Insufficient stock: on hand {on_hand}, requested delta {qty}.",
            code="INSUFFICIENT_STOCK",
        )

    movement = StockMovement(
        organization_id=organization_id,
        product_id=product_id,
        warehouse_id=warehouse_id,
        movement_type=movement_type,
        quantity=qty,
        unit_cost=to_money(unit_cost),
        reference_type=reference_type,
        reference_id=str(reference_id) if reference_id else None,
        reason=reason,
        created_by=actor_id,
    )
    db.add(movement)
    db.flush()
    record_audit(
        db,
        organization_id=organization_id,
        actor_id=actor_id,
        action=f"inventory.movement.{movement_type}",
        resource_type="stock_movement",
        resource_id=movement.id,
        metadata={"product_id": str(product_id), "quantity": str(qty)},
    )
    return movement


class ProductCreate(BaseModel):
    sku: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=200)
    category_id: uuid.UUID | None = None
    default_vendor_id: uuid.UUID | None = None
    category_name: str = Field(default="Umum", min_length=1, max_length=80)
    unit_of_measure: str = "pcs"
    min_stock: int = Field(default=5, ge=0)
    location: str = Field(default="-", max_length=120)
    initial_quantity: Decimal = Field(default=Decimal("0"), ge=0)
    unit_cost: Decimal = Field(default=Decimal("0"), ge=0)
    sale_price: Decimal = Field(default=Decimal("0"), ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class ProductUpdate(BaseModel):
    sku: str | None = Field(default=None, min_length=1, max_length=64)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    default_vendor_id: uuid.UUID | None = None
    category_name: str | None = Field(default=None, min_length=1, max_length=80)
    unit_of_measure: str | None = Field(default=None, min_length=1, max_length=32)
    min_stock: int | None = Field(default=None, ge=0)
    location: str | None = Field(default=None, max_length=120)
    unit_cost: Decimal | None = Field(default=None, ge=0)
    sale_price: Decimal | None = Field(default=None, ge=0)
    status: str | None = None


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    sku: str
    name: str
    default_vendor_id: uuid.UUID | None = None
    category_name: str
    unit_of_measure: str
    min_stock: int
    location: str
    unit_cost: Decimal
    sale_price: Decimal
    currency: str
    status: str


class QuickStockAdjustIn(BaseModel):
    delta: Decimal
    warehouse_id: uuid.UUID | None = None
    reason: str | None = None


class WarehouseCreate(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=160)
    branch_id: uuid.UUID | None = None
    location: str | None = None


class WarehouseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    code: str
    name: str
    location: str | None
    status: str


class StockMovementCreate(BaseModel):
    product_id: uuid.UUID
    warehouse_id: uuid.UUID
    movement_type: str = Field(pattern="^(in|out|adjustment)$")
    quantity: Decimal
    unit_cost: Decimal = Field(default=Decimal("0"), ge=0)
    reason: str | None = None


class StockMovementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    product_id: uuid.UUID
    warehouse_id: uuid.UUID
    movement_type: str
    quantity: Decimal
    unit_cost: Decimal
    reference_type: str | None
    reference_id: str | None
    reason: str | None


router = APIRouter(prefix="/api/v1/inventory", tags=["Inventory"])


@router.get("/products", response_model=list[ProductOut])
def list_products(
    ctx: AuthContext = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db),
) -> list[Product]:
    return list(
        db.scalars(
            select(Product)
            .where(Product.organization_id == ctx.organization.id)
            .order_by(Product.name)
        ).all()
    )


@router.post("/products", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    ctx: AuthContext = Depends(require_permissions("inventory.write")),
    db: Session = Depends(get_db),
) -> Product:
    prod = Product(
        organization_id=ctx.organization.id,
        sku=payload.sku.strip().upper(),
        name=payload.name.strip(),
        category_id=payload.category_id,
        default_vendor_id=payload.default_vendor_id,
        category_name=payload.category_name.strip() or "Umum",
        unit_of_measure=payload.unit_of_measure.strip() or "pcs",
        min_stock=payload.min_stock,
        location=payload.location.strip() or "-",
        unit_cost=to_money(payload.unit_cost),
        sale_price=to_money(payload.sale_price),
        currency=payload.currency.upper(),
    )
    db.add(prod)
    db.flush()

    if payload.initial_quantity > 0:
        wh = ensure_default_warehouse(db, ctx.organization.id)
        record_stock_movement(
            db,
            organization_id=ctx.organization.id,
            actor_id=ctx.user.id,
            product_id=prod.id,
            warehouse_id=wh.id,
            movement_type="in",
            quantity=payload.initial_quantity,
            unit_cost=prod.unit_cost,
            reference_type="opening_stock",
            reason="Stok awal barang baru",
        )

    db.commit()
    db.refresh(prod)
    return prod


@router.patch("/products/{product_id}", response_model=ProductOut)
def update_product(
    product_id: uuid.UUID,
    payload: ProductUpdate,
    ctx: AuthContext = Depends(require_permissions("inventory.write")),
    db: Session = Depends(get_db),
) -> Product:
    prod = db.scalar(
        select(Product).where(
            Product.id == product_id, Product.organization_id == ctx.organization.id
        )
    )
    if not prod:
        raise NotFoundError("Product", product_id)
    data = payload.model_dump(exclude_unset=True)
    if "sku" in data and data["sku"]:
        data["sku"] = data["sku"].strip().upper()
    if "unit_cost" in data and data["unit_cost"] is not None:
        data["unit_cost"] = to_money(data["unit_cost"])
    if "sale_price" in data and data["sale_price"] is not None:
        data["sale_price"] = to_money(data["sale_price"])
    for k, v in data.items():
        setattr(prod, k, v)
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="inventory.product.update",
        resource_type="product",
        resource_id=prod.id,
    )
    db.commit()
    db.refresh(prod)
    return prod


@router.post("/products/{product_id}/adjust", response_model=StockMovementOut)
def quick_adjust_stock(
    product_id: uuid.UUID,
    payload: QuickStockAdjustIn,
    ctx: AuthContext = Depends(require_permissions("inventory.write")),
    db: Session = Depends(get_db),
) -> StockMovement:
    prod = db.scalar(
        select(Product).where(
            Product.id == product_id, Product.organization_id == ctx.organization.id
        )
    )
    if not prod:
        raise NotFoundError("Product", product_id)
    if payload.warehouse_id:
        wh = db.scalar(
            select(Warehouse).where(
                Warehouse.id == payload.warehouse_id,
                Warehouse.organization_id == ctx.organization.id,
            )
        )
        if not wh:
            raise NotFoundError("Warehouse", payload.warehouse_id)
    else:
        wh = ensure_default_warehouse(db, ctx.organization.id)

    mtype = "in" if payload.delta > 0 else "out"
    qty = abs(payload.delta)
    movement = record_stock_movement(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        product_id=prod.id,
        warehouse_id=wh.id,
        movement_type=mtype,
        quantity=qty,
        unit_cost=prod.unit_cost,
        reference_type="quick_adjust",
        reason=payload.reason or ("Stok masuk" if mtype == "in" else "Stok keluar"),
    )
    db.commit()
    db.refresh(movement)
    return movement


@router.get("/warehouses", response_model=list[WarehouseOut])
def list_warehouses(
    ctx: AuthContext = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db),
) -> list[Warehouse]:
    return list(
        db.scalars(
            select(Warehouse)
            .where(Warehouse.organization_id == ctx.organization.id)
            .order_by(Warehouse.name)
        ).all()
    )


@router.post("/warehouses", response_model=WarehouseOut, status_code=status.HTTP_201_CREATED)
def create_warehouse(
    payload: WarehouseCreate,
    ctx: AuthContext = Depends(require_permissions("inventory.write")),
    db: Session = Depends(get_db),
) -> Warehouse:
    wh = Warehouse(organization_id=ctx.organization.id, **payload.model_dump())
    db.add(wh)
    db.commit()
    db.refresh(wh)
    return wh


@router.get("/movements", response_model=list[StockMovementOut])
def list_movements(
    product_id: uuid.UUID | None = None,
    ctx: AuthContext = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db),
) -> list[StockMovement]:
    stmt = select(StockMovement).where(StockMovement.organization_id == ctx.organization.id)
    if product_id:
        stmt = stmt.where(StockMovement.product_id == product_id)
    return list(db.scalars(stmt.order_by(StockMovement.created_at.desc()).limit(200)).all())


@router.post("/movements", response_model=StockMovementOut, status_code=status.HTTP_201_CREATED)
def create_movement(
    payload: StockMovementCreate,
    ctx: AuthContext = Depends(require_permissions("inventory.write")),
    db: Session = Depends(get_db),
) -> StockMovement:
    prod = db.scalar(
        select(Product).where(
            Product.id == payload.product_id, Product.organization_id == ctx.organization.id
        )
    )
    if not prod:
        raise NotFoundError("Product", payload.product_id)
    wh = db.scalar(
        select(Warehouse).where(
            Warehouse.id == payload.warehouse_id, Warehouse.organization_id == ctx.organization.id
        )
    )
    if not wh:
        raise NotFoundError("Warehouse", payload.warehouse_id)

    movement = record_stock_movement(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        product_id=prod.id,
        warehouse_id=wh.id,
        movement_type=payload.movement_type,
        quantity=payload.quantity,
        unit_cost=payload.unit_cost or prod.unit_cost,
        reference_type="manual_adjustment",
        reason=payload.reason,
    )
    db.commit()
    db.refresh(movement)
    return movement


@router.get("/valuation")
def inventory_valuation(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    ctx: AuthContext = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db),
) -> dict:
    from app.modules.vendors import Vendor

    vendor_map = {
        v.id: v.name
        for v in db.scalars(
            select(Vendor).where(Vendor.organization_id == ctx.organization.id)
        ).all()
    }
    products = list(
        db.scalars(
            select(Product)
            .where(Product.organization_id == ctx.organization.id)
            .order_by(Product.name)
        ).all()
    )
    items = []
    total_value = Decimal("0.0000")
    total_stock = Decimal("0.0000")
    low_stock_count = 0
    categories_set: set[str] = set()

    q = (search or "").strip().lower()
    cat_filter = (category or "").strip()

    for p in products:
        categories_set.add(p.category_name or "Umum")
        qty = get_stock_on_hand(db, organization_id=ctx.organization.id, product_id=p.id)
        val = to_money(qty * to_money(p.unit_cost))
        is_low = qty <= Decimal(p.min_stock)
        total_value += val
        total_stock += qty
        if is_low:
            low_stock_count += 1

        if cat_filter and (p.category_name or "Umum") != cat_filter:
            continue
        if q and not (
            q in p.name.lower()
            or q in p.sku.lower()
            or q in (p.location or "").lower()
            or q in (p.category_name or "").lower()
        ):
            continue

        items.append(
            {
                "product_id": str(p.id),
                "sku": p.sku,
                "name": p.name,
                "default_vendor_id": str(p.default_vendor_id) if p.default_vendor_id else None,
                "vendor_name": vendor_map.get(p.default_vendor_id) if p.default_vendor_id else None,
                "category_name": p.category_name or "Umum",
                "unit_of_measure": p.unit_of_measure,
                "min_stock": p.min_stock,
                "location": p.location or "-",
                "on_hand": str(qty),
                "is_low_stock": is_low,
                "unit_cost": str(p.unit_cost),
                "sale_price": str(p.sale_price),
                "currency": p.currency,
                "total_value": str(val),
                "status": p.status,
            }
        )

    return {
        "currency": ctx.organization.base_currency,
        "total_items": len(products),
        "total_stock": str(total_stock),
        "low_stock_count": low_stock_count,
        "total_categories": len(categories_set),
        "categories": sorted(categories_set),
        "total_value": str(total_value),
        "items": items,
    }
