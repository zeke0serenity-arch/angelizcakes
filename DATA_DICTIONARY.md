# Angeliz Cakes — Data Dictionary

Complete single-table PostgreSQL data dictionary generated from `backend/database/schema.prisma` (37 tables, 550 columns).

| Column Name | Data Type | Constraints | Foreign Key | Description |
|---|---|---|---|---|
| `SuperAdmin.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `SuperAdmin`. |
| `SuperAdmin.email` | `TEXT / VARCHAR` | NOT NULL, UNIQUE | — | Email. |
| `SuperAdmin.password` | `TEXT / VARCHAR` | NOT NULL | — | Hash this before storing! |
| `SuperAdmin.mustChangePassword` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Must Change Password. |
| `SuperAdmin.role` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"super_admin"` | — | Role. |
| `SuperAdmin.permissions` | `TEXT / VARCHAR[]` | NOT NULL | — | e.g., ["manage_users", "manage_branches", "view_reports", "manage_inventory", "manage_promotions"] |
| `SuperAdmin.managedBranches` | `INTEGER[]` | NOT NULL, DEFAULT `[]` | — | Empty = all branches, or specific branch IDs |
| `SuperAdmin.canManipulateBranches` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can Manipulate Branches. |
| `SuperAdmin.canManipulateUsers` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can Manipulate Users. |
| `SuperAdmin.canManipulateAdmins` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can Manipulate Admins. |
| `SuperAdmin.canManipulateCustomers` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can Manipulate Customers. |
| `SuperAdmin.canManipulateOrders` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can Manipulate Orders. |
| `SuperAdmin.canManipulateInventory` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can Manipulate Inventory. |
| `SuperAdmin.canManipulatePromotions` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can Manipulate Promotions. |
| `SuperAdmin.canViewReports` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can View Reports. |
| `SuperAdmin.canViewAuditLogs` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can View Audit Logs. |
| `SuperAdmin.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `SuperAdmin.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `Admin.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `Admin`. |
| `Admin.email` | `TEXT / VARCHAR` | NOT NULL, UNIQUE | — | Email. |
| `Admin.password` | `TEXT / VARCHAR` | NOT NULL | — | Hash this before storing! |
| `Admin.mustChangePassword` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Must Change Password. |
| `Admin.role` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"admin"` | — | Role. |
| `Admin.permissions` | `TEXT / VARCHAR[]` | NOT NULL | — | Subset of super_admin: ["manage_orders", "view_inventory", "view_customers"] |
| `Admin.assignedBranchId` | `INTEGER` | NULL | — | Admin assigned to specific branch (NULL = all branches for this admin) |
| `Admin.isActive` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Is Active. |
| `Admin.lastLogin` | `TIMESTAMP` | NULL | — | Last Login. |
| `Admin.canManipulateOrders` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can only manipulate orders in their branch |
| `Admin.canManipulateInventory` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can only see/edit inventory for their branch |
| `Admin.canViewReports` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Can only view reports for their branch |
| `Admin.canManipulateCustomers` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Cannot manipulate customers (read-only) |
| `Admin.canManipulateUsers` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Cannot create/edit other users |
| `Admin.canManipulatePromotions` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Cannot manipulate promotions |
| `Admin.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `Admin.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `Branch.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `Branch`. |
| `Branch.name` | `TEXT / VARCHAR` | NOT NULL, UNIQUE | — | Name. |
| `Branch.location` | `TEXT / VARCHAR` | NULL | — | Location. |
| `Branch.description` | `TEXT / VARCHAR` | NULL | — | Description. |
| `Branch.operatingHours` | `TEXT / VARCHAR` | NULL | — | Operating Hours. |
| `Branch.imageUrl` | `TEXT / VARCHAR` | NULL | — | Image Url. |
| `Branch.mapUrl` | `TEXT / VARCHAR` | NULL | — | Map Url. |
| `Branch.phone` | `TEXT / VARCHAR` | NULL | — | Phone. |
| `Branch.email` | `TEXT / VARCHAR` | NULL | — | Email. |
| `Branch.isActive` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Is Active. |
| `Branch.canControlProductionStatus` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Can Control Production Status. |
| `Branch.latitude` | `DOUBLE PRECISION` | NULL | — | Latitude. |
| `Branch.longitude` | `DOUBLE PRECISION` | NULL | — | Longitude. |
| `Branch.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `Branch.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `Customer.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `Customer`. |
| `Customer.email` | `TEXT / VARCHAR` | NOT NULL, UNIQUE | — | Email. |
| `Customer.emailVerified` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Email Verified. |
| `Customer.emailVerificationCodeHash` | `TEXT / VARCHAR` | NULL | — | Email Verification Code Hash. |
| `Customer.emailVerificationExpiresAt` | `TIMESTAMP` | NULL | — | Email Verification Expires At. |
| `Customer.emailVerificationSentAt` | `TIMESTAMP` | NULL | — | Email Verification Sent At. |
| `Customer.emailVerificationAttempts` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Email Verification Attempts. |
| `Customer.passwordResetCodeHash` | `TEXT / VARCHAR` | NULL | — | Password Reset Code Hash. |
| `Customer.passwordResetExpiresAt` | `TIMESTAMP` | NULL | — | Password Reset Expires At. |
| `Customer.passwordResetSentAt` | `TIMESTAMP` | NULL | — | Password Reset Sent At. |
| `Customer.passwordResetAttempts` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Password Reset Attempts. |
| `Customer.phone` | `TEXT / VARCHAR` | NULL | — | Phone. |
| `Customer.name` | `TEXT / VARCHAR` | NOT NULL | — | Name. |
| `Customer.passwordHash` | `TEXT / VARCHAR` | NULL | — | Password Hash. |
| `Customer.address` | `TEXT / VARCHAR` | NULL | — | Address. |
| `Customer.city` | `TEXT / VARCHAR` | NULL | — | City. |
| `Customer.postalCode` | `TEXT / VARCHAR` | NULL | — | Postal Code. |
| `Customer.preferredContactMethod` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"email"` | — | email, phone, sms |
| `Customer.isActive` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Is Active. |
| `Customer.isBlocked` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Is Blocked. |
| `Customer.blockedReason` | `TEXT / VARCHAR` | NULL | — | Reason for blocking if blocked |
| `Customer.totalSpent` | `DECIMAL(12,2)` | NOT NULL, DEFAULT `0` | — | Total Spent. |
| `Customer.orderCount` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Order Count. |
| `Customer.customerSince` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Customer Since. |
| `Customer.lastOrderDate` | `TIMESTAMP` | NULL | — | Last Order Date. |
| `Customer.favoriteProducts` | `INTEGER[]` | NOT NULL, DEFAULT `[]` | — | Product IDs |
| `Customer.specialRequests` | `TEXT / VARCHAR` | NULL | — | e.g., allergies, dietary restrictions, special instructions |
| `Customer.tags` | `TEXT / VARCHAR[]` | NOT NULL, DEFAULT `[]` | — | Tags. |
| `Customer.channel` | `TEXT / VARCHAR` | NULL | — | Channel. |
| `Customer.preferences` | `JSONB` | NULL | — | Preferences. |
| `Customer.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `Customer.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `BranchInventory.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `BranchInventory`. |
| `BranchInventory.branchId` | `INTEGER` | NOT NULL | `Branch.id` (Cascade) | Foreign key referencing `Branch.id`. |
| `BranchInventory.productId` | `INTEGER` | NOT NULL | `Product.id` (Cascade) | Foreign key referencing `Product.id`. |
| `BranchInventory.quantity` | `INTEGER` | NOT NULL | — | Quantity. |
| `BranchInventory.price` | `DECIMAL(12,2)` | NOT NULL | — | Price for this branch (can differ per branch) |
| `BranchInventory.lowStockThreshold` | `INTEGER` | NOT NULL, DEFAULT `5` | — | Low Stock Threshold. |
| `BranchInventory.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `BranchInventory.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `Product.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `Product`. |
| `Product.sku` | `TEXT / VARCHAR` | NOT NULL, UNIQUE | — | Sku. |
| `Product.name` | `TEXT / VARCHAR` | NOT NULL | — | Name. |
| `Product.description` | `TEXT / VARCHAR` | NULL | — | Description. |
| `Product.basePrice` | `DECIMAL(12,2)` | NOT NULL | — | Base Price. |
| `Product.category` | `TEXT / VARCHAR` | NULL | — | e.g., "cake", "cupcake", "pastry" |
| `Product.subCategory` | `TEXT / VARCHAR` | NULL | — | Sub Category. |
| `Product.imageUrl` | `TEXT / VARCHAR` | NULL | — | Image Url. |
| `Product.categoryId` | `INTEGER` | NULL | `ProductCategory.id` (SetNull) | Foreign key referencing `ProductCategory.id`. |
| `Product.isActive` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Is Active. |
| `Product.cost` | `DECIMAL(12,2)` | NULL | — | Cost. |
| `Product.classification` | `JSONB` | NULL | — | Classification. |
| `Product.tag` | `TEXT / VARCHAR` | NULL | — | Tag. |
| `Product.ingredients` | `JSONB` | NULL | — | Ingredients. |
| `Product.allergens` | `TEXT / VARCHAR` | NULL | — | Allergens. |
| `Product.flavors` | `JSONB` | NULL | — | Flavors. |
| `Product.showPOS` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Show POS. |
| `Product.showOnline` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Show Online. |
| `Product.allowCustomization` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Allow Customization. |
| `Product.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `Product.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `Promotion.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `Promotion`. |
| `Promotion.name` | `TEXT / VARCHAR` | NOT NULL | — | Name. |
| `Promotion.description` | `TEXT / VARCHAR` | NULL | — | Description. |
| `Promotion.code` | `TEXT / VARCHAR` | NOT NULL, UNIQUE | — | Promo code (e.g., "SAVE20", "SUMMER10") |
| `Promotion.discountType` | `TEXT / VARCHAR` | NOT NULL | — | "percentage" or "fixed_amount" |
| `Promotion.discountValue` | `DECIMAL(12,2)` | NOT NULL | — | e.g., 20 for 20%, or 50 for a fixed discount |
| `Promotion.applicableProducts` | `INTEGER[]` | NOT NULL, DEFAULT `[]` | — | Empty = all products |
| `Promotion.applicableBranches` | `INTEGER[]` | NOT NULL, DEFAULT `[]` | — | Empty = all branches |
| `Promotion.maxUses` | `INTEGER` | NULL | — | Max times code can be used (NULL = unlimited) |
| `Promotion.usedCount` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Used Count. |
| `Promotion.maxUsesPerCustomer` | `INTEGER` | NULL | — | Max uses per customer (NULL = unlimited) |
| `Promotion.startDate` | `TIMESTAMP` | NOT NULL | — | Start Date. |
| `Promotion.endDate` | `TIMESTAMP` | NOT NULL | — | End Date. |
| `Promotion.isActive` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Is Active. |
| `Promotion.minOrderValue` | `DECIMAL(12,2)` | NULL | — | Minimum order amount to apply promotion |
| `Promotion.createdBy` | `TEXT / VARCHAR` | NULL | — | Super Admin email |
| `Promotion.updatedBy` | `TEXT / VARCHAR` | NULL | — | Updated By. |
| `Promotion.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `Promotion.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `Order.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `Order`. |
| `Order.orderNumber` | `TEXT / VARCHAR` | NULL, UNIQUE | — | Order Number. |
| `Order.referenceNumber` | `TEXT / VARCHAR` | NULL | — | Reference Number. |
| `Order.orderType` | `TEXT / VARCHAR` | NULL | — | menu, custom-cake, package, pos |
| `Order.customerId` | `INTEGER` | NOT NULL | `Customer.id` (Restrict) | Foreign key referencing `Customer.id`. |
| `Order.branchId` | `INTEGER` | NOT NULL | `Branch.id` (Restrict) | Which branch processed this order |
| `Order.status` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"pending"` | — | pending, confirmed, processing, ready, completed, cancelled |
| `Order.productionStatus` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"Preparing"` | — | Preparing, Baking, Decorating, Ready, Completed, Cancelled |
| `Order.orderDate` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Order Date. |
| `Order.deliveryDate` | `TIMESTAMP` | NULL | — | Delivery Date. |
| `Order.deliveryTime` | `TEXT / VARCHAR` | NULL | — | e.g., "10:00 AM - 12:00 PM" |
| `Order.deliveryAddress` | `TEXT / VARCHAR` | NULL | — | Might differ from customer address |
| `Order.deliveryCity` | `TEXT / VARCHAR` | NULL | — | Delivery City. |
| `Order.deliveryPostalCode` | `TEXT / VARCHAR` | NULL | — | Delivery Postal Code. |
| `Order.isPickup` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Is Pickup. |
| `Order.isForSomeoneElse` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Is For Someone Else. |
| `Order.recipientName` | `TEXT / VARCHAR` | NULL | — | Recipient Name. |
| `Order.recipientPhone` | `TEXT / VARCHAR` | NULL | — | Recipient Phone. |
| `Order.recipientAddress` | `TEXT / VARCHAR` | NULL | — | Recipient Address. |
| `Order.giftMessage` | `TEXT / VARCHAR` | NULL | — | Gift Message. |
| `Order.subtotal` | `DECIMAL(12,2)` | NOT NULL | — | Subtotal. |
| `Order.discountAmount` | `DECIMAL(12,2)` | NOT NULL, DEFAULT `0` | — | Amount off from promotion |
| `Order.promotionCode` | `TEXT / VARCHAR` | NULL | — | Promotion Code. |
| `Order.taxAmount` | `DECIMAL(12,2)` | NOT NULL, DEFAULT `0` | — | Tax Amount. |
| `Order.totalAmount` | `DECIMAL(12,2)` | NOT NULL | — | Total Amount. |
| `Order.paymentMethod` | `TEXT / VARCHAR` | NULL | — | cash, card, etc. |
| `Order.paymentStatus` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"pending"` | — | pending, completed, failed |
| `Order.paymentIntentId` | `TEXT / VARCHAR` | NULL, UNIQUE | — | Payment Intent Id. |
| `Order.paymentEnvironment` | `TEXT / VARCHAR` | NULL | — | Payment Environment. |
| `Order.paymentIntentCreating` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Payment Intent Creating. |
| `Order.specialInstructions` | `TEXT / VARCHAR` | NULL | — | Custom notes, allergies, decorations, etc. |
| `Order.additionalInformation` | `TEXT / VARCHAR` | NULL | — | Additional Information. |
| `Order.retouches` | `JSONB` | NULL | — | Age, dedicationName, character, specifications |
| `Order.rating` | `INTEGER` | NULL | — | 1-5 stars |
| `Order.feedback` | `TEXT / VARCHAR` | NULL | — | Customer review |
| `Order.channel` | `TEXT / VARCHAR` | NULL | — | Channel. |
| `Order.createdBy` | `TEXT / VARCHAR` | NULL | — | Admin email who created order |
| `Order.updatedBy` | `TEXT / VARCHAR` | NULL | — | Last admin who updated order |
| `Order.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `Order.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `PaymentAttempt.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `PaymentAttempt`. |
| `PaymentAttempt.orderId` | `INTEGER` | NOT NULL | `Order.id` (Cascade) | Foreign key referencing `Order.id`. |
| `PaymentAttempt.environment` | `TEXT / VARCHAR` | NOT NULL | — | Environment. |
| `PaymentAttempt.paymentIntentId` | `TEXT / VARCHAR` | NOT NULL, UNIQUE | — | Payment Intent Id. |
| `PaymentAttempt.providerPaymentId` | `TEXT / VARCHAR` | NULL | — | Provider Payment Id. |
| `PaymentAttempt.status` | `TEXT / VARCHAR` | NOT NULL | — | Status. |
| `PaymentAttempt.amount` | `DECIMAL(12,2)` | NOT NULL | — | Amount. |
| `PaymentAttempt.currency` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"PHP"` | — | Currency. |
| `PaymentAttempt.paymentMethod` | `TEXT / VARCHAR` | NULL | — | Payment Method. |
| `PaymentAttempt.lastEventType` | `TEXT / VARCHAR` | NULL | — | Last Event Type. |
| `PaymentAttempt.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `PaymentAttempt.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `OrderItem.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `OrderItem`. |
| `OrderItem.orderId` | `INTEGER` | NOT NULL | `Order.id` (Cascade) | Foreign key referencing `Order.id`. |
| `OrderItem.productId` | `INTEGER` | NULL | `Product.id` (SetNull) | Foreign key referencing `Product.id`. |
| `OrderItem.customCakeRequestId` | `INTEGER` | NULL | `CustomCakeRequest.id` (SetNull) | Foreign key referencing `CustomCakeRequest.id`. |
| `OrderItem.quantity` | `INTEGER` | NOT NULL | — | Quantity. |
| `OrderItem.pricePerUnit` | `DECIMAL(12,2)` | NOT NULL | — | Price Per Unit. |
| `OrderItem.subtotal` | `DECIMAL(12,2)` | NOT NULL | — | quantity * pricePerUnit |
| `OrderItem.customizations` | `TEXT / VARCHAR` | NULL | — | e.g., JSON: {"flavor": "chocolate", "icing": "vanilla", "decoration": "sprinkles"} |
| `OrderItem.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `AuditLog.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `AuditLog`. |
| `AuditLog.action` | `TEXT / VARCHAR` | NOT NULL | — | e.g., "order_created", "inventory_updated", "customer_blocked", "promotion_created" |
| `AuditLog.entity` | `TEXT / VARCHAR` | NOT NULL | — | e.g., "Order", "Inventory", "Customer", "Admin", "Promotion" |
| `AuditLog.entityId` | `TEXT / VARCHAR` | NOT NULL | — | Entity Id. |
| `AuditLog.changedBy` | `TEXT / VARCHAR` | NOT NULL | — | Super Admin or Admin email |
| `AuditLog.branchId` | `INTEGER` | NULL | — | Which branch (if applicable) |
| `AuditLog.details` | `TEXT / VARCHAR` | NULL | — | JSON string of what changed |
| `AuditLog.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `BranchDailyReport.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `BranchDailyReport`. |
| `BranchDailyReport.branchId` | `INTEGER` | NOT NULL | `Branch.id` (Cascade) | Foreign key referencing `Branch.id`. |
| `BranchDailyReport.reportDate` | `TIMESTAMP` | NOT NULL | — | Report Date. |
| `BranchDailyReport.managerName` | `TEXT / VARCHAR` | NOT NULL | — | Manager Name. |
| `BranchDailyReport.reportData` | `JSONB` | NOT NULL | — | Report Data. |
| `BranchDailyReport.submittedAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Submitted At. |
| `GoogleAccount.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `GoogleAccount`. |
| `GoogleAccount.googleId` | `TEXT / VARCHAR` | NOT NULL, UNIQUE | — | Google Id. |
| `GoogleAccount.customerId` | `INTEGER` | NULL, UNIQUE | `Customer.id` (SetNull) | Foreign key referencing `Customer.id`. |
| `GoogleAccount.name` | `TEXT / VARCHAR` | NULL | — | Name. |
| `GoogleAccount.email` | `TEXT / VARCHAR` | NULL | — | Email. |
| `GoogleAccount.profileImage` | `TEXT / VARCHAR` | NULL | — | Profile Image. |
| `GoogleAccount.phoneNumber` | `TEXT / VARCHAR` | NULL | — | Phone Number. |
| `GoogleAccount.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `GoogleAccount.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `ProductImage.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `ProductImage`. |
| `ProductImage.productId` | `INTEGER` | NOT NULL | `Product.id` (Cascade) | Foreign key referencing `Product.id`. |
| `ProductImage.imageData` | `TEXT / VARCHAR` | NOT NULL | — | Image Data. |
| `ProductImage.contentType` | `TEXT / VARCHAR` | NOT NULL | — | Content Type. |
| `ProductImage.sortOrder` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Sort Order. |
| `ProductImage.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `PortfolioImage.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `PortfolioImage`. |
| `PortfolioImage.title` | `TEXT / VARCHAR` | NOT NULL | — | Title. |
| `PortfolioImage.altText` | `TEXT / VARCHAR` | NULL | — | Alt Text. |
| `PortfolioImage.imageUrl` | `TEXT / VARCHAR` | NULL | — | Image Url. |
| `PortfolioImage.imageData` | `TEXT / VARCHAR` | NULL | — | Image Data. |
| `PortfolioImage.contentType` | `TEXT / VARCHAR` | NULL | — | Content Type. |
| `PortfolioImage.sortOrder` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Sort Order. |
| `PortfolioImage.isActive` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Is Active. |
| `PortfolioImage.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `PortfolioImage.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `ProductCategory.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `ProductCategory`. |
| `ProductCategory.branchId` | `INTEGER` | NULL | `Branch.id` (Cascade) | Foreign key referencing `Branch.id`. |
| `ProductCategory.name` | `TEXT / VARCHAR` | NOT NULL | — | Name. |
| `ProductCategory.description` | `TEXT / VARCHAR` | NULL | — | Description. |
| `ProductCategory.color` | `TEXT / VARCHAR` | NULL | — | Color. |
| `ProductCategory.iconType` | `TEXT / VARCHAR` | NULL | — | Icon Type. |
| `ProductCategory.sortOrder` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Sort Order. |
| `ProductCategory.isActive` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Is Active. |
| `ProductCategory.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `ProductCategory.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `InventoryLot.id` | `TEXT / VARCHAR` | PK, NOT NULL, DEFAULT `cuid()` | — | Primary key identifier for `InventoryLot`. |
| `InventoryLot.branchId` | `INTEGER` | NOT NULL | `Branch.id` (Cascade) | Foreign key referencing `Branch.id`. |
| `InventoryLot.productId` | `INTEGER` | NULL | `Product.id` (SetNull) | Foreign key referencing `Product.id`. |
| `InventoryLot.itemName` | `TEXT / VARCHAR` | NOT NULL | — | Item Name. |
| `InventoryLot.category` | `TEXT / VARCHAR` | NOT NULL | — | Category. |
| `InventoryLot.batchCode` | `TEXT / VARCHAR` | NOT NULL | — | Batch Code. |
| `InventoryLot.quantity` | `INTEGER` | NOT NULL | — | Quantity. |
| `InventoryLot.minStock` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Min Stock. |
| `InventoryLot.unit` | `TEXT / VARCHAR` | NOT NULL | — | Unit. |
| `InventoryLot.receivedAt` | `TIMESTAMP` | NOT NULL | — | Received At. |
| `InventoryLot.expiresAt` | `TIMESTAMP` | NULL | — | Expires At. |
| `InventoryLot.unitPrice` | `DECIMAL(12,2)` | NOT NULL | — | Unit Price. |
| `InventoryLot.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `InventoryLot.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `BranchSettings.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `BranchSettings`. |
| `BranchSettings.branchId` | `INTEGER` | NOT NULL, UNIQUE | `Branch.id` (Cascade) | Foreign key referencing `Branch.id`. |
| `BranchSettings.branchOpen` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Branch Open. |
| `BranchSettings.operatingHours` | `JSONB` | NOT NULL | — | Operating Hours. |
| `BranchSettings.cutoffTime` | `TEXT / VARCHAR` | NULL | — | Cutoff Time. |
| `BranchSettings.sameDayOrders` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Same Day Orders. |
| `BranchSettings.capacities` | `JSONB` | NOT NULL | — | Capacities. |
| `BranchSettings.utilization` | `JSONB` | NULL | — | Utilization. |
| `BranchSettings.announcement` | `TEXT / VARCHAR` | NULL | — | Announcement. |
| `BranchSettings.currentSlotId` | `TEXT / VARCHAR` | NULL | — | Current Slot Id. |
| `BranchSettings.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `BranchSettings.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `BranchTimeSlot.id` | `TEXT / VARCHAR` | PK, NOT NULL, DEFAULT `cuid()` | — | Primary key identifier for `BranchTimeSlot`. |
| `BranchTimeSlot.branchId` | `INTEGER` | NOT NULL | `Branch.id` (Cascade) | Foreign key referencing `Branch.id`. |
| `BranchTimeSlot.settingsId` | `INTEGER` | NULL | `BranchSettings.id` (Cascade) | Foreign key referencing `BranchSettings.id`. |
| `BranchTimeSlot.label` | `TEXT / VARCHAR` | NOT NULL | — | Label. |
| `BranchTimeSlot.startTime` | `TEXT / VARCHAR` | NOT NULL | — | Start Time. |
| `BranchTimeSlot.endTime` | `TEXT / VARCHAR` | NOT NULL | — | End Time. |
| `BranchTimeSlot.capacity` | `INTEGER` | NOT NULL | — | Capacity. |
| `BranchTimeSlot.utilization` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Utilization. |
| `BranchTimeSlot.isActive` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Is Active. |
| `BranchTimeSlot.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `BranchTimeSlot.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `CustomizationOption.id` | `TEXT / VARCHAR` | PK, NOT NULL, DEFAULT `cuid()` | — | Primary key identifier for `CustomizationOption`. |
| `CustomizationOption.step` | `INTEGER` | NOT NULL | — | Step. |
| `CustomizationOption.field` | `TEXT / VARCHAR` | NOT NULL | — | Field. |
| `CustomizationOption.value` | `TEXT / VARCHAR` | NOT NULL | — | Value. |
| `CustomizationOption.displayName` | `TEXT / VARCHAR` | NULL | — | Display Name. |
| `CustomizationOption.description` | `TEXT / VARCHAR` | NULL | — | Description. |
| `CustomizationOption.price` | `DECIMAL(12,2)` | NULL | — | Price. |
| `CustomizationOption.count` | `INTEGER` | NULL | — | Count. |
| `CustomizationOption.fulfillmentType` | `TEXT / VARCHAR` | NULL | — | Fulfillment Type. |
| `CustomizationOption.location` | `TEXT / VARCHAR` | NULL | — | Location. |
| `CustomizationOption.fee` | `DECIMAL(12,2)` | NULL | — | Fee. |
| `CustomizationOption.sortOrder` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Sort Order. |
| `CustomizationOption.isActive` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Is Active. |
| `CustomizationOption.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `CustomizationOption.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `CustomCakeRequest.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `CustomCakeRequest`. |
| `CustomCakeRequest.requestNumber` | `TEXT / VARCHAR` | NOT NULL, UNIQUE, DEFAULT `cuid()` | — | Request Number. |
| `CustomCakeRequest.customerId` | `INTEGER` | NULL | `Customer.id` (SetNull) | Foreign key referencing `Customer.id`. |
| `CustomCakeRequest.branchId` | `INTEGER` | NULL | `Branch.id` (SetNull) | Foreign key referencing `Branch.id`. |
| `CustomCakeRequest.contactName` | `TEXT / VARCHAR` | NOT NULL | — | Contact Name. |
| `CustomCakeRequest.contactPhone` | `TEXT / VARCHAR` | NOT NULL | — | Contact Phone. |
| `CustomCakeRequest.contactEmail` | `TEXT / VARCHAR` | NULL | — | Contact Email. |
| `CustomCakeRequest.occasion` | `TEXT / VARCHAR` | NOT NULL | — | Occasion. |
| `CustomCakeRequest.theme` | `TEXT / VARCHAR` | NOT NULL | — | Theme. |
| `CustomCakeRequest.structureType` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"Tier"` | — | Structure Type. |
| `CustomCakeRequest.size` | `TEXT / VARCHAR` | NOT NULL | — | Size. |
| `CustomCakeRequest.sizePrice` | `DECIMAL(12,2)` | NOT NULL | — | Size Price. |
| `CustomCakeRequest.tierDimensions` | `JSONB` | NULL | — | Tier Dimensions. |
| `CustomCakeRequest.selectionBasePrice` | `DECIMAL(12,2)` | NOT NULL, DEFAULT `0` | — | Selection Base Price. |
| `CustomCakeRequest.layers` | `TEXT / VARCHAR` | NULL | — | Layers. |
| `CustomCakeRequest.layersCount` | `INTEGER` | NULL | — | Layers Count. |
| `CustomCakeRequest.tiers` | `TEXT / VARCHAR` | NULL | — | Tiers. |
| `CustomCakeRequest.tiersCount` | `INTEGER` | NULL | — | Tiers Count. |
| `CustomCakeRequest.flavor` | `TEXT / VARCHAR` | NOT NULL | — | Flavor. |
| `CustomCakeRequest.baseFrosting` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"Standard"` | — | Base Frosting. |
| `CustomCakeRequest.outerFinish` | `TEXT / VARCHAR` | NULL | — | Outer Finish. |
| `CustomCakeRequest.addOns` | `TEXT / VARCHAR` | NULL | — | Add Ons. |
| `CustomCakeRequest.stepNotes` | `JSONB` | NULL | — | Step Notes. |
| `CustomCakeRequest.dedication` | `TEXT / VARCHAR` | NULL | — | Dedication. |
| `CustomCakeRequest.requestedDate` | `TIMESTAMP` | NOT NULL | — | Requested Date. |
| `CustomCakeRequest.requestedTime` | `TEXT / VARCHAR` | NULL | — | Requested Time. |
| `CustomCakeRequest.fulfillmentMethod` | `TEXT / VARCHAR` | NOT NULL | — | Fulfillment Method. |
| `CustomCakeRequest.fulfillmentFee` | `DECIMAL(12,2)` | NOT NULL, DEFAULT `0` | — | Fulfillment Fee. |
| `CustomCakeRequest.deliveryAddress` | `TEXT / VARCHAR` | NULL | — | Delivery Address. |
| `CustomCakeRequest.isForSomeoneElse` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Is For Someone Else. |
| `CustomCakeRequest.recipientName` | `TEXT / VARCHAR` | NULL | — | Recipient Name. |
| `CustomCakeRequest.recipientContact` | `TEXT / VARCHAR` | NULL | — | Recipient Contact. |
| `CustomCakeRequest.recipientAddress` | `TEXT / VARCHAR` | NULL | — | Recipient Address. |
| `CustomCakeRequest.giftMessage` | `TEXT / VARCHAR` | NULL | — | Gift Message. |
| `CustomCakeRequest.preferredPaymentMethod` | `TEXT / VARCHAR` | NULL | — | Preferred Payment Method. |
| `CustomCakeRequest.notes` | `TEXT / VARCHAR` | NULL | — | Notes. |
| `CustomCakeRequest.dueTime` | `TEXT / VARCHAR` | NULL | — | Due Time. |
| `CustomCakeRequest.productionStage` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"design"` | — | Production Stage. |
| `CustomCakeRequest.priority` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"medium"` | — | Priority. |
| `CustomCakeRequest.assignedStaffId` | `TEXT / VARCHAR` | NULL | `StaffMember.id` (SetNull) | Foreign key referencing `StaffMember.id`. |
| `CustomCakeRequest.internalNotes` | `TEXT / VARCHAR` | NULL | — | Internal Notes. |
| `CustomCakeRequest.quotedTotal` | `DECIMAL(12,2)` | NULL | — | Quoted Total. |
| `CustomCakeRequest.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `CustomCakeRequest.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `CustomCakeReferenceImage.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `CustomCakeReferenceImage`. |
| `CustomCakeReferenceImage.requestId` | `INTEGER` | NOT NULL | `CustomCakeRequest.id` (Cascade) | Foreign key referencing `CustomCakeRequest.id`. |
| `CustomCakeReferenceImage.storageKey` | `TEXT / VARCHAR` | NOT NULL, UNIQUE | — | Storage Key. |
| `CustomCakeReferenceImage.fileName` | `TEXT / VARCHAR` | NOT NULL | — | File Name. |
| `CustomCakeReferenceImage.contentType` | `TEXT / VARCHAR` | NULL | — | Content Type. |
| `CustomCakeReferenceImage.imageData` | `TEXT / VARCHAR` | NULL | — | Image Data. |
| `CustomCakeReferenceImage.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `Inquiry.id` | `TEXT / VARCHAR` | PK, NOT NULL | — | Primary key identifier for `Inquiry`. |
| `Inquiry.customerId` | `INTEGER` | NULL | `Customer.id` (SetNull) | Foreign key referencing `Customer.id`. |
| `Inquiry.branchId` | `INTEGER` | NULL | `Branch.id` (SetNull) | Foreign key referencing `Branch.id`. |
| `Inquiry.customerName` | `TEXT / VARCHAR` | NOT NULL | — | Customer Name. |
| `Inquiry.phone` | `TEXT / VARCHAR` | NULL | — | Phone. |
| `Inquiry.email` | `TEXT / VARCHAR` | NULL | — | Email. |
| `Inquiry.eventDate` | `TIMESTAMP` | NULL | — | Event Date. |
| `Inquiry.summary` | `TEXT / VARCHAR` | NOT NULL | — | Summary. |
| `Inquiry.type` | `TEXT / VARCHAR` | NOT NULL | — | Type. |
| `Inquiry.estimatedBudget` | `DECIMAL(12,2)` | NULL | — | Estimated Budget. |
| `Inquiry.status` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"new"` | — | Status. |
| `Inquiry.details` | `JSONB` | NULL | — | Details. |
| `Inquiry.notes` | `TEXT / VARCHAR` | NULL | — | Notes. |
| `Inquiry.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `Inquiry.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `CateringBooking.id` | `TEXT / VARCHAR` | PK, NOT NULL | — | Primary key identifier for `CateringBooking`. |
| `CateringBooking.bookingNumber` | `TEXT / VARCHAR` | NULL, UNIQUE | — | Booking Number. |
| `CateringBooking.referenceNumber` | `TEXT / VARCHAR` | NULL | — | Reference Number. |
| `CateringBooking.customerId` | `INTEGER` | NULL | `Customer.id` (SetNull) | Foreign key referencing `Customer.id`. |
| `CateringBooking.branchId` | `INTEGER` | NULL | `Branch.id` (SetNull) | Foreign key referencing `Branch.id`. |
| `CateringBooking.clientName` | `TEXT / VARCHAR` | NOT NULL | — | Client Name. |
| `CateringBooking.phone` | `TEXT / VARCHAR` | NULL | — | Phone. |
| `CateringBooking.email` | `TEXT / VARCHAR` | NULL | — | Email. |
| `CateringBooking.eventDate` | `TIMESTAMP` | NOT NULL | — | Event Date. |
| `CateringBooking.eventTime` | `TEXT / VARCHAR` | NULL | — | Event Time. |
| `CateringBooking.eventType` | `TEXT / VARCHAR` | NOT NULL | — | Event Type. |
| `CateringBooking.packageId` | `TEXT / VARCHAR` | NULL | — | Package Id. |
| `CateringBooking.packageTitle` | `TEXT / VARCHAR` | NULL | — | Package Title. |
| `CateringBooking.venue` | `TEXT / VARCHAR` | NULL | — | Venue. |
| `CateringBooking.guestCount` | `INTEGER` | NULL | — | Guest Count. |
| `CateringBooking.fulfillmentMethod` | `TEXT / VARCHAR` | NULL | — | Fulfillment Method. |
| `CateringBooking.deliveryAddress` | `TEXT / VARCHAR` | NULL | — | Delivery Address. |
| `CateringBooking.isForSomeoneElse` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Is For Someone Else. |
| `CateringBooking.recipientName` | `TEXT / VARCHAR` | NULL | — | Recipient Name. |
| `CateringBooking.recipientContact` | `TEXT / VARCHAR` | NULL | — | Recipient Contact. |
| `CateringBooking.recipientAddress` | `TEXT / VARCHAR` | NULL | — | Recipient Address. |
| `CateringBooking.giftMessage` | `TEXT / VARCHAR` | NULL | — | Gift Message. |
| `CateringBooking.additionalInformation` | `TEXT / VARCHAR` | NULL | — | Additional Information. |
| `CateringBooking.total` | `DECIMAL(12,2)` | NOT NULL | — | Total. |
| `CateringBooking.confirmedPrice` | `DECIMAL(12,2)` | NULL | — | Confirmed Price. |
| `CateringBooking.priceStatus` | `TEXT / VARCHAR` | NULL | — | Price Status. |
| `CateringBooking.deposit` | `DECIMAL(12,2)` | NOT NULL, DEFAULT `0` | — | Deposit. |
| `CateringBooking.paymentMethod` | `TEXT / VARCHAR` | NULL | — | Payment Method. |
| `CateringBooking.paymentStatus` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"unpaid"` | — | Payment Status. |
| `CateringBooking.paymentIntentId` | `TEXT / VARCHAR` | NULL | — | Payment Intent Id. |
| `CateringBooking.paymentEnvironment` | `TEXT / VARCHAR` | NULL | — | Payment Environment. |
| `CateringBooking.status` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"pending"` | — | Status. |
| `CateringBooking.bookingStatus` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"Booking Requested"` | — | Booking Status. |
| `CateringBooking.notes` | `TEXT / VARCHAR` | NULL | — | Notes. |
| `CateringBooking.menu` | `JSONB` | NULL | — | Menu. |
| `CateringBooking.inclusions` | `JSONB` | NULL | — | Inclusions. |
| `CateringBooking.unselectedInclusions` | `JSONB` | NULL | — | Unselected Inclusions. |
| `CateringBooking.staff` | `JSONB` | NULL | — | Staff. |
| `CateringBooking.checklist` | `JSONB` | NULL | — | Checklist. |
| `CateringBooking.setupTime` | `TEXT / VARCHAR` | NULL | — | Setup Time. |
| `CateringBooking.updatedBy` | `TEXT / VARCHAR` | NULL | — | Updated By. |
| `CateringBooking.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `CateringBooking.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `CateringPackage.id` | `TEXT / VARCHAR` | PK, NOT NULL | — | Primary key identifier for `CateringPackage`. |
| `CateringPackage.category` | `TEXT / VARCHAR` | NOT NULL | — | Category. |
| `CateringPackage.categoryLabel` | `TEXT / VARCHAR` | NULL | — | Category Label. |
| `CateringPackage.title` | `TEXT / VARCHAR` | NOT NULL | — | Title. |
| `CateringPackage.description` | `TEXT / VARCHAR` | NOT NULL | — | Description. |
| `CateringPackage.imageUrl` | `TEXT / VARCHAR` | NOT NULL | — | Image Url. |
| `CateringPackage.pax` | `TEXT / VARCHAR` | NULL | — | Pax. |
| `CateringPackage.price` | `DECIMAL(12,2)` | NULL | — | Price. |
| `CateringPackage.bookingOnly` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Booking Only. |
| `CateringPackage.allowQuantityChanges` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Allow Quantity Changes. |
| `CateringPackage.itemIds` | `JSONB` | NULL | — | Item Ids. |
| `CateringPackage.includes` | `JSONB` | NOT NULL | — | Includes. |
| `CateringPackage.priceOptions` | `JSONB` | NOT NULL | — | Price Options. |
| `CateringPackage.sortOrder` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Sort Order. |
| `CateringPackage.isActive` | `BOOLEAN` | NOT NULL, DEFAULT `true` | — | Is Active. |
| `CateringPackage.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `CateringPackage.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `StaffMember.id` | `TEXT / VARCHAR` | PK, NOT NULL | — | Primary key identifier for `StaffMember`. |
| `StaffMember.branchId` | `INTEGER` | NULL | `Branch.id` (SetNull) | Foreign key referencing `Branch.id`. |
| `StaffMember.name` | `TEXT / VARCHAR` | NOT NULL | — | Name. |
| `StaffMember.role` | `TEXT / VARCHAR` | NOT NULL | — | Role. |
| `StaffMember.email` | `TEXT / VARCHAR` | NULL | — | Email. |
| `StaffMember.phone` | `TEXT / VARCHAR` | NULL | — | Phone. |
| `StaffMember.emergencyContactName` | `TEXT / VARCHAR` | NULL | — | Emergency Contact Name. |
| `StaffMember.emergencyContactPhone` | `TEXT / VARCHAR` | NULL | — | Emergency Contact Phone. |
| `StaffMember.access` | `JSONB` | NULL | — | Access. |
| `StaffMember.duty` | `TEXT / VARCHAR` | NULL | — | Duty. |
| `StaffMember.status` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"active"` | — | Status. |
| `StaffMember.lastLogin` | `TIMESTAMP` | NULL | — | Last Login. |
| `StaffMember.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `StaffMember.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `StaffShift.id` | `TEXT / VARCHAR` | PK, NOT NULL | — | Primary key identifier for `StaffShift`. |
| `StaffShift.staffId` | `TEXT / VARCHAR` | NOT NULL | `StaffMember.id` (Cascade) | Foreign key referencing `StaffMember.id`. |
| `StaffShift.branchId` | `INTEGER` | NULL | `Branch.id` (SetNull) | Foreign key referencing `Branch.id`. |
| `StaffShift.date` | `TIMESTAMP` | NOT NULL | — | Date. |
| `StaffShift.shiftType` | `TEXT / VARCHAR` | NOT NULL | — | Shift Type. |
| `StaffShift.scheduledIn` | `TEXT / VARCHAR` | NOT NULL | — | Scheduled In. |
| `StaffShift.scheduledOut` | `TEXT / VARCHAR` | NOT NULL | — | Scheduled Out. |
| `StaffShift.timeIn` | `TEXT / VARCHAR` | NULL | — | Time In. |
| `StaffShift.timeOut` | `TEXT / VARCHAR` | NULL | — | Time Out. |
| `StaffShift.status` | `TEXT / VARCHAR` | NOT NULL | — | Status. |
| `StaffShift.isLate` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Is Late. |
| `StaffShift.hours` | `DECIMAL(6,2)` | NULL | — | Hours. |
| `StaffShift.duty` | `TEXT / VARCHAR` | NULL | — | Duty. |
| `StaffShift.tasks` | `JSONB` | NULL | — | Tasks. |
| `StaffShift.notes` | `TEXT / VARCHAR` | NULL | — | Notes. |
| `StaffShift.overtimeApproved` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Overtime Approved. |
| `StaffShift.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `StaffShift.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `Conversation.id` | `TEXT / VARCHAR` | PK, NOT NULL | — | Primary key identifier for `Conversation`. |
| `Conversation.customerId` | `INTEGER` | NULL | `Customer.id` (SetNull) | Foreign key referencing `Customer.id`. |
| `Conversation.branchId` | `INTEGER` | NULL | `Branch.id` (SetNull) | Foreign key referencing `Branch.id`. |
| `Conversation.contactName` | `TEXT / VARCHAR` | NOT NULL | — | Contact Name. |
| `Conversation.contact` | `TEXT / VARCHAR` | NULL | — | Contact. |
| `Conversation.email` | `TEXT / VARCHAR` | NULL | — | Email. |
| `Conversation.channel` | `TEXT / VARCHAR` | NOT NULL | — | Channel. |
| `Conversation.topic` | `TEXT / VARCHAR` | NULL | — | Topic. |
| `Conversation.status` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"open"` | — | Status. |
| `Conversation.isOnline` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Is Online. |
| `Conversation.isVip` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Is Vip. |
| `Conversation.unreadCount` | `INTEGER` | NOT NULL, DEFAULT `0` | — | Unread Count. |
| `Conversation.filterType` | `TEXT / VARCHAR` | NULL | — | Filter Type. |
| `Conversation.tag` | `TEXT / VARCHAR` | NULL | — | Tag. |
| `Conversation.customerSince` | `TEXT / VARCHAR` | NULL | — | Customer Since. |
| `Conversation.recentOrders` | `JSONB` | NULL | — | Recent Orders. |
| `Conversation.internalNote` | `TEXT / VARCHAR` | NULL | — | Internal Note. |
| `Conversation.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `Conversation.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `ConversationMessage.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `ConversationMessage`. |
| `ConversationMessage.conversationId` | `TEXT / VARCHAR` | NOT NULL | `Conversation.id` (Cascade) | Foreign key referencing `Conversation.id`. |
| `ConversationMessage.direction` | `TEXT / VARCHAR` | NOT NULL | — | Direction. |
| `ConversationMessage.content` | `TEXT / VARCHAR` | NOT NULL | — | Content. |
| `ConversationMessage.sentAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Sent At. |
| `ConversationMessage.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `CustomerFeedback.id` | `TEXT / VARCHAR` | PK, NOT NULL, DEFAULT `cuid()` | — | Primary key identifier for `CustomerFeedback`. |
| `CustomerFeedback.customerId` | `INTEGER` | NULL | `Customer.id` (SetNull) | Foreign key referencing `Customer.id`. |
| `CustomerFeedback.orderId` | `INTEGER` | NULL | `Order.id` (SetNull) | Foreign key referencing `Order.id`. |
| `CustomerFeedback.bookingId` | `TEXT / VARCHAR` | NULL | — | Booking Id. |
| `CustomerFeedback.branchId` | `INTEGER` | NULL | `Branch.id` (SetNull) | Foreign key referencing `Branch.id`. |
| `CustomerFeedback.customerName` | `TEXT / VARCHAR` | NULL | — | Customer Name. |
| `CustomerFeedback.rating` | `INTEGER` | NULL | — | Rating. |
| `CustomerFeedback.message` | `TEXT / VARCHAR` | NOT NULL | — | Message. |
| `CustomerFeedback.source` | `TEXT / VARCHAR` | NULL | — | Source. |
| `CustomerFeedback.status` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"new"` | — | Status. |
| `CustomerFeedback.submittedAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Submitted At. |
| `CustomerFeedback.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `CustomerFeedback.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `SupportTicket.id` | `TEXT / VARCHAR` | PK, NOT NULL | — | Primary key identifier for `SupportTicket`. |
| `SupportTicket.customerId` | `INTEGER` | NULL | `Customer.id` (SetNull) | Foreign key referencing `Customer.id`. |
| `SupportTicket.branchId` | `INTEGER` | NULL | `Branch.id` (SetNull) | Foreign key referencing `Branch.id`. |
| `SupportTicket.author` | `TEXT / VARCHAR` | NOT NULL | — | Author. |
| `SupportTicket.category` | `TEXT / VARCHAR` | NOT NULL | — | Category. |
| `SupportTicket.priority` | `TEXT / VARCHAR` | NOT NULL | — | Priority. |
| `SupportTicket.subject` | `TEXT / VARCHAR` | NOT NULL | — | Subject. |
| `SupportTicket.description` | `TEXT / VARCHAR` | NOT NULL | — | Description. |
| `SupportTicket.status` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"open"` | — | Status. |
| `SupportTicket.submittedAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Submitted At. |
| `SupportTicket.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `SupportTicket.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `SupportTicketReply.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `SupportTicketReply`. |
| `SupportTicketReply.ticketId` | `TEXT / VARCHAR` | NOT NULL | `SupportTicket.id` (Cascade) | Foreign key referencing `SupportTicket.id`. |
| `SupportTicketReply.author` | `TEXT / VARCHAR` | NOT NULL | — | Author. |
| `SupportTicketReply.message` | `TEXT / VARCHAR` | NOT NULL | — | Message. |
| `SupportTicketReply.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `SupportTicketAttachment.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `SupportTicketAttachment`. |
| `SupportTicketAttachment.ticketId` | `TEXT / VARCHAR` | NOT NULL | `SupportTicket.id` (Cascade) | Foreign key referencing `SupportTicket.id`. |
| `SupportTicketAttachment.fileName` | `TEXT / VARCHAR` | NOT NULL | — | File Name. |
| `SupportTicketAttachment.storageKey` | `TEXT / VARCHAR` | NOT NULL, UNIQUE | — | Storage Key. |
| `SupportTicketAttachment.contentType` | `TEXT / VARCHAR` | NULL | — | Content Type. |
| `SupportTicketAttachment.fileData` | `TEXT / VARCHAR` | NULL | — | File Data. |
| `SupportTicketAttachment.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `Notification.id` | `TEXT / VARCHAR` | PK, NOT NULL | — | Primary key identifier for `Notification`. |
| `Notification.branchId` | `INTEGER` | NULL | `Branch.id` (Cascade) | Foreign key referencing `Branch.id`. |
| `Notification.category` | `TEXT / VARCHAR` | NOT NULL | — | Category. |
| `Notification.categoryKey` | `TEXT / VARCHAR` | NULL | — | Category Key. |
| `Notification.priority` | `TEXT / VARCHAR` | NOT NULL | — | Priority. |
| `Notification.iconType` | `TEXT / VARCHAR` | NULL | — | Icon Type. |
| `Notification.title` | `TEXT / VARCHAR` | NOT NULL | — | Title. |
| `Notification.message` | `TEXT / VARCHAR` | NOT NULL | — | Message. |
| `Notification.isRead` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Is Read. |
| `Notification.isReadByOwner` | `BOOLEAN` | NULL | — | Is Read By Owner. |
| `Notification.isReadByBranch` | `BOOLEAN` | NULL | — | Is Read By Branch. |
| `Notification.details` | `JSONB` | NULL | — | Details. |
| `Notification.actions` | `JSONB` | NULL | — | Actions. |
| `Notification.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `SystemSetting.id` | `INTEGER` | PK, NOT NULL, DEFAULT `1` | — | Primary key identifier for `SystemSetting`. |
| `SystemSetting.businessName` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"Angeliz Cakes"` | — | Business Name. |
| `SystemSetting.currency` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"PHP (₱)"` | — | Currency. |
| `SystemSetting.timezone` | `TEXT / VARCHAR` | NOT NULL, DEFAULT `"Asia/Manila"` | — | Timezone. |
| `SystemSetting.mfaRoles` | `TEXT / VARCHAR[]` | NOT NULL, DEFAULT `[]` | — | Mfa Roles. |
| `SystemSetting.updatedAt` | `TIMESTAMP` | NOT NULL, AUTO-UPDATE | — | Timestamp when the record was last updated. |
| `TrustedDevice.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `TrustedDevice`. |
| `TrustedDevice.superAdminId` | `INTEGER` | NULL | — | Super Admin Id. |
| `TrustedDevice.adminId` | `INTEGER` | NULL | — | Admin Id. |
| `TrustedDevice.deviceTokenHash` | `TEXT / VARCHAR` | NOT NULL, UNIQUE | — | Device Token Hash. |
| `TrustedDevice.deviceName` | `TEXT / VARCHAR` | NOT NULL | — | Device Name. |
| `TrustedDevice.userAgent` | `TEXT / VARCHAR` | NULL | — | User Agent. |
| `TrustedDevice.ipAddress` | `TEXT / VARCHAR` | NULL | — | Ip Address. |
| `TrustedDevice.lastUsedAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Last Used At. |
| `TrustedDevice.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
| `InternalMessage.id` | `INTEGER` | PK, NOT NULL, DEFAULT `autoincrement()` | — | Primary key identifier for `InternalMessage`. |
| `InternalMessage.branchId` | `INTEGER` | NOT NULL | — | Branch Id. |
| `InternalMessage.senderRole` | `TEXT / VARCHAR` | NOT NULL | — | Sender Role. |
| `InternalMessage.senderName` | `TEXT / VARCHAR` | NOT NULL | — | Sender Name. |
| `InternalMessage.senderEmail` | `TEXT / VARCHAR` | NOT NULL | — | Sender Email. |
| `InternalMessage.body` | `TEXT / VARCHAR` | NOT NULL | — | Body. |
| `InternalMessage.isReadByOwner` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Is Read By Owner. |
| `InternalMessage.isReadByBranch` | `BOOLEAN` | NOT NULL, DEFAULT `false` | — | Is Read By Branch. |
| `InternalMessage.createdAt` | `TIMESTAMP` | NOT NULL, DEFAULT `now()` | — | Timestamp when the record was created. |
