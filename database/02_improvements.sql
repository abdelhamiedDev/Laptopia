/* =====================================================================
   Laptopia - Database improvements (run AFTER 01_schema.sql)
   ---------------------------------------------------------------------
   Every change here is a constraint or an index. None of them changes
   a column that already exists, so the ERD and Class Diagram stay valid.
   ===================================================================== */
USE ecommerce_store;
GO
-- Filtered indexes require these settings (SSMS has them ON by default, sqlcmd does not).
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

/* ---------------------------------------------------------------------
   1) Business rules the schema did not enforce yet
   --------------------------------------------------------------------- */

-- A customer can have only ONE default address.
-- "Filtered unique index": the uniqueness applies only to rows WHERE is_default = 1.
CREATE UNIQUE INDEX UX_address_one_default
    ON customers.address (customer_id)
    WHERE is_default = 1;

-- A logged-in customer has only ONE cart (guests are identified by session_key).
CREATE UNIQUE INDEX UX_cart_customer
    ON shopping.cart (customer_id)
    WHERE customer_id IS NOT NULL;

CREATE UNIQUE INDEX UX_cart_session_key
    ON shopping.cart (session_key)
    WHERE session_key IS NOT NULL;

-- A product has only ONE primary image.
CREATE UNIQUE INDEX UX_product_image_one_primary
    ON catalog.product_image (product_id)
    WHERE is_primary = 1;

-- The same gateway transaction must never be recorded twice
-- (SRS risk R-01: "avoid duplicate successful charges").
CREATE UNIQUE INDEX UX_payment_provider_reference
    ON sales.payment (provider_reference)
    WHERE provider_reference IS NOT NULL;
GO

/* ---------------------------------------------------------------------
   2) Indexes on foreign keys
   SQL Server creates indexes for PRIMARY KEY and UNIQUE automatically,
   but NOT for FOREIGN KEY columns. Without them every JOIN or
   "WHERE customer_id = ..." scans the whole table (NFR-01 performance).
   --------------------------------------------------------------------- */
CREATE INDEX IX_product_category        ON catalog.product (category_id);
CREATE INDEX IX_product_image_product   ON catalog.product_image (product_id);
CREATE INDEX IX_address_customer        ON customers.address (customer_id);
CREATE INDEX IX_support_message_customer ON customers.support_message (customer_id);
CREATE INDEX IX_reset_token_customer    ON customers.password_reset_token (customer_id);
CREATE INDEX IX_cart_item_product       ON shopping.cart_item (product_id);
CREATE INDEX IX_orders_customer         ON sales.orders (customer_id);
CREATE INDEX IX_orders_created_at       ON sales.orders (created_at);   -- sales report by date range (FR-23)
CREATE INDEX IX_order_item_order        ON sales.order_item (order_id);
CREATE INDEX IX_order_item_product      ON sales.order_item (product_id);
CREATE INDEX IX_payment_order           ON sales.payment (order_id);
CREATE INDEX IX_review_product          ON sales.review (product_id);
CREATE INDEX IX_notification_order      ON sales.notification (order_id);
CREATE INDEX IX_audit_log_admin_user    ON admin.audit_log (admin_user_id);
GO

/* ---------------------------------------------------------------------
   3) Brand (new column - remember to add it to the ERD and Class Diagram)
   A laptop & spare-parts store needs "filter by brand" (Dell, HP, Lenovo...).
   Nullable, because some generic parts have no brand.
   --------------------------------------------------------------------- */
ALTER TABLE catalog.product ADD brand NVARCHAR(100) NULL;
GO
CREATE INDEX IX_product_brand ON catalog.product (brand);
GO

/* Note: cart_item (cart_id) and review (customer_id) need no extra index:
   they are already the first column of a UNIQUE constraint. */
