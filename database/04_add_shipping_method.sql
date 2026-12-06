/* The database on the development machine was created before the column
   sales.orders.shipping_method was added to 01_schema.sql (FR-12 needs it).
   This script adds it only if it is missing, so it is safe to run anytime. */
USE ecommerce_store;
GO
IF COL_LENGTH('sales.orders', 'shipping_method') IS NULL
BEGIN
    ALTER TABLE sales.orders ADD shipping_method VARCHAR(30) NOT NULL
        CONSTRAINT DF_orders_shipping_method DEFAULT 'STANDARD';
    PRINT 'Added sales.orders.shipping_method';
END
ELSE
    PRINT 'sales.orders.shipping_method already exists';
GO
