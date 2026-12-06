USE ecommerce_store;

CREATE SCHEMA catalog;
GO

CREATE SCHEMA customers;
GO

CREATE SCHEMA admin;
GO

CREATE SCHEMA shopping;
GO

CREATE SCHEMA sales;
GO

CREATE TABLE catalog.category (
	category_id INT IDENTITY(1,1) CONSTRAINT PK_category PRIMARY KEY,
	name NVARCHAR(100) NOT NULL CONSTRAINT UQ_category_name UNIQUE,
	description NVARCHAR(MAX),
	status VARCHAR(20) NOT NULL CONSTRAINT DF_category_status DEFAULT 'ACTIVE'
		CONSTRAINT CK_category_status CHECK (status in ('ACTIVE', 'INACTIVE'))
);


CREATE TABLE catalog.product (
	product_id INT IDENTITY(1,1) CONSTRAINT PK_product PRIMARY KEY,
	category_id	INT NOT NULL CONSTRAINT FK_product_category REFERENCES catalog.category (category_id),
	name NVARCHAR(150) NOT NULL,
	description NVARCHAR(MAX),
	price DECIMAL(10,2) NOT NULL CONSTRAINT CK_product_price CHECK (price >= 0),
	sku VARCHAR(50) NOT NULL CONSTRAINT UQ_product_sku UNIQUE,
	stock_qty INT NOT NULL CONSTRAINT DF_product_stock_qty DEFAULT 0
		CONSTRAINT CK_product_stock_qty CHECK (stock_qty >= 0),
	active_status BIT NOT NULL CONSTRAINT DF_product_active_status DEFAULT 1
);


CREATE TABLE customers.customer (
	customer_id INT IDENTITY(1,1) CONSTRAINT PK_customer PRIMARY KEY,
	full_name NVARCHAR(100) NOT NULL,
	email VARCHAR(255) NOT NULL CONSTRAINT UQ_customer_email UNIQUE,
	password_hash VARCHAR(255) NOT NULL,
	phone VARCHAR(20),
	created_at DATETIME2 NOT NULL CONSTRAINT DF_customer_created_at DEFAULT SYSDATETIME(),
	status VARCHAR(20) NOT NULL CONSTRAINT CK_customer_status CHECK (status in ('ACTIVE','INACTIVE'))
		CONSTRAINT DF_customer_status DEFAULT 'ACTIVE'
);


CREATE TABLE admin.admin_user(
	admin_user_id INT IDENTITY(1,1) CONSTRAINT PK_admin_user PRIMARY KEY,
	username VARCHAR(50) NOT NULL CONSTRAINT UQ_admin_user_username UNIQUE,
	password_hash VARCHAR(255) NOT NULL,
	role VARCHAR(30) NOT NULL CONSTRAINT CK_admin_user_role 
		CHECK (role in ('ADMINISTRATOR','STORE_STAFF','CUSTOMER_SUPPORT')),
	status VARCHAR(20) NOT NULL CONSTRAINT CK_admin_user_status CHECK (status in ('ACTIVE','INACTIVE'))
		CONSTRAINT DF_admin_user_status DEFAULT 'ACTIVE'
);


CREATE TABLE admin.audit_log(
	audit_id INT IDENTITY(1,1) CONSTRAINT PK_audit_log PRIMARY KEY,
	admin_user_id INT NOT NULL CONSTRAINT FK_audit_log_admin_user REFERENCES admin.admin_user (admin_user_id),
	action VARCHAR(100) NOT NULL,
	affected_record VARCHAR(100),
	created_at DATETIME2 NOT NULL CONSTRAINT DF_audit_log_created_at DEFAULT SYSDATETIME()
);


CREATE TABLE customers.address(
	address_id INT IDENTITY(1,1) CONSTRAINT PK_address PRIMARY KEY,
	customer_id INT NOT NULL CONSTRAINT FK_address_customer REFERENCES customers.customer (customer_id) 
		ON DELETE CASCADE,
	recipient_name NVARCHAR(100) NOT NULL,
	phone VARCHAR(20) NOT NULL,
	address_lines NVARCHAR(255) NOT NULL,
	city NVARCHAR(100) NOT NULL,
	postal_code VARCHAR(20),
	is_default BIT NOT NULL CONSTRAINT DF_address_is_default DEFAULT 0
);


CREATE TABLE customers.support_message(
	message_id INT IDENTITY(1,1) CONSTRAINT PK_support_message PRIMARY KEY,
	customer_id INT CONSTRAINT FK_support_message_customer 
		REFERENCES customers.customer (customer_id),
	contact_name NVARCHAR(100) NOT NULL,
	contact_email VARCHAR(255) NOT NULL,
	message NVARCHAR(MAX) NOT NULL,
	created_at DATETIME2 NOT NULL CONSTRAINT DF_support_message_created_at DEFAULT SYSDATETIME(),
	status VARCHAR(20) NOT NULL CONSTRAINT CK_support_message_status CHECK (status in ('OPEN','RESOLVED'))
		CONSTRAINT DF_support_message_status DEFAULT 'OPEN'
);


CREATE TABLE shopping.cart(
	cart_id INT IDENTITY(1,1) CONSTRAINT PK_cart PRIMARY KEY,
	customer_id INT CONSTRAINT FK_cart_customer REFERENCES customers.customer (customer_id)
		ON DELETE CASCADE,
	session_key VARCHAR(100),
	updated_at DATETIME2 NOT NULL CONSTRAINT DF_cart_updated_at DEFAULT SYSDATETIME(),
	CONSTRAINT CK_cart_owner CHECK (customer_id IS NOT NULL OR session_key IS NOT NULL)
);


CREATE TABLE shopping.cart_item(
	cart_item_id INT IDENTITY(1,1) CONSTRAINT PK_cart_item PRIMARY KEY,
	cart_id INT NOT NULL CONSTRAINT FK_cart_item_cart REFERENCES shopping.cart (cart_id)
		ON DELETE CASCADE,
	product_id INT NOT NULL CONSTRAINT FK_cart_item_product REFERENCES catalog.product (product_id),
	quantity INT NOT NULL CONSTRAINT CK_cart_item_quantity CHECK (quantity > 0)
		CONSTRAINT DF_cart_item_quantity DEFAULT 1,
	captured_unit_price DECIMAL(10,2) NOT NULL CONSTRAINT CK_cart_item_captured_unit_price
		CHECK (captured_unit_price >= 0),
	CONSTRAINT UQ_cart_item_cart_product UNIQUE (cart_id, product_id)
);


CREATE TABLE sales.orders(
	order_id INT IDENTITY(1,1) CONSTRAINT PK_orders PRIMARY KEY,
	customer_id INT CONSTRAINT FK_orders_customer REFERENCES customers.customer (customer_id),
	address_snapshot NVARCHAR(MAX) NOT NULL,
	order_status VARCHAR(20) NOT NULL CONSTRAINT CK_orders_order_status 
		CHECK (order_status in ('DELIVERED','SHIPPED','PROCESSING','CANCELLED'))
		CONSTRAINT DF_orders_order_status DEFAULT 'PROCESSING',
	subtotal DECIMAL(10,2) NOT NULL CONSTRAINT CK_orders_subtotal CHECK (subtotal >= 0),
	shipping_fee DECIMAL(10,2) NOT NULL CONSTRAINT CK_orders_shipping_fee CHECK (shipping_fee >= 0),
	discount_total DECIMAL(10,2) NOT NULL CONSTRAINT CK_orders_discount_total CHECK (discount_total >= 0),
	grand_total DECIMAL(10,2) NOT NULL CONSTRAINT CK_orders_grand_total CHECK (grand_total >= 0),
	created_at DATETIME2 NOT NULL CONSTRAINT DF_orders_created_at DEFAULT SYSDATETIME(),
	contact_phone VARCHAR(20),
	contact_email VARCHAR(255) NOT NULL,
	shipping_method VARCHAR(30) NOT NULL,
	CONSTRAINT CK_orders_totals CHECK (grand_total = subtotal + shipping_fee - discount_total)
);

CREATE TABLE sales.order_item(
	order_item_id INT IDENTITY(1,1) CONSTRAINT PK_order_item PRIMARY KEY,
	order_id INT NOT NULL CONSTRAINT FK_order_item_orders REFERENCES sales.orders (order_id),
	product_id INT NOT NULL CONSTRAINT FK_order_item_product REFERENCES catalog.product(product_id),
	product_name_snapshot NVARCHAR(150) NOT NULL,
	quantity INT NOT NULL CONSTRAINT CK_order_item_quantity CHECK (quantity > 0)
		CONSTRAINT DF_order_item_quantity DEFAULT 1,
	unit_price DECIMAL(10,2) NOT NULL CONSTRAINT CK_order_item_unit_price CHECK (unit_price >= 0)
);


CREATE TABLE customers.password_reset_token(
	password_reset_token_id	INT IDENTITY(1,1) CONSTRAINT PK_password_reset_token PRIMARY KEY,
	customer_id INT NOT NULL CONSTRAINT FK_password_reset_token_customer 
		REFERENCES customers.customer (customer_id) ON DELETE CASCADE,
	token_hash VARCHAR(255) NOT NULL CONSTRAINT UQ_password_reset_token_token_hash UNIQUE,
	expires_at DATETIME2 NOT NULL,
	used_at DATETIME2
);


CREATE TABLE catalog.product_image(
	product_image_id INT IDENTITY(1,1) CONSTRAINT PK_product_image PRIMARY KEY,
	product_id INT NOT NULL CONSTRAINT FK_product_image_product REFERENCES catalog.product (product_id),
	image_url VARCHAR(500) NOT NULL,
	sort_order INT NOT NULL CONSTRAINT DF_product_image_sort_order DEFAULT 1,
	is_primary BIT NOT NULL CONSTRAINT DF_product_image_is_primary DEFAULT 0
);


CREATE TABLE sales.payment(
	payment_id INT IDENTITY(1,1) CONSTRAINT PK_payment PRIMARY KEY,
	order_id INT NOT NULL CONSTRAINT FK_payment_orders REFERENCES sales.orders (order_id),
	provider_reference VARCHAR(100),
	amount DECIMAL(10,2) NOT NULL CONSTRAINT CK_payment_amount CHECK (amount >= 0),
	payment_method VARCHAR(30) NOT NULL,
	payment_status VARCHAR(20) NOT NULL CONSTRAINT CK_payment_payment_status 
		CHECK (payment_status in ('PENDING','SUCCESSFUL','FAILED'))
		CONSTRAINT DF_payment_payment_status DEFAULT 'PENDING',
	created_at DATETIME2 NOT NULL CONSTRAINT DF_payment_created_at DEFAULT SYSDATETIME()
);


CREATE TABLE sales.review(
	review_id INT IDENTITY(1,1) CONSTRAINT PK_review PRIMARY KEY,
	customer_id INT NOT NULL CONSTRAINT FK_review_customer REFERENCES customers.customer (customer_id),
	product_id INT NOT NULL CONSTRAINT FK_review_product REFERENCES catalog.product(product_id),
	rating TINYINT NOT NULL CONSTRAINT CK_review_rating CHECK (rating BETWEEN 1 AND 5),
	comment NVARCHAR(MAX),
	moderation_status VARCHAR(20) NOT NULL CONSTRAINT CK_review_moderation_status 
		CHECK (moderation_status in ('PENDING','APPROVED','REJECTED'))
		CONSTRAINT DF_review_moderation_status DEFAULT 'PENDING',
	created_at DATETIME2 NOT NULL CONSTRAINT DF_review_created_at DEFAULT SYSDATETIME(),
	CONSTRAINT UQ_review_customer_product UNIQUE (customer_id, product_id)
);


CREATE TABLE sales.notification(
	notification_id INT IDENTITY(1,1) CONSTRAINT PK_notification PRIMARY KEY,
	order_id INT NOT NULL CONSTRAINT FK_notification_orders REFERENCES sales.orders (order_id),
	channel VARCHAR(10) NOT NULL CONSTRAINT CK_notification_channel CHECK (channel in ('SMS','EMAIL')),
	event_type VARCHAR(30) NOT NULL,
	delivery_status VARCHAR(20) NOT NULL CONSTRAINT CK_notification_delivery_status
		CHECK (delivery_status in ('PENDING', 'SENT', 'FAILED'))
		CONSTRAINT DF_notification_delivery_status DEFAULT 'PENDING',
	created_at DATETIME2 NOT NULL CONSTRAINT DF_notification_created_at DEFAULT SYSDATETIME(),
	failure_reason NVARCHAR(255) 
);