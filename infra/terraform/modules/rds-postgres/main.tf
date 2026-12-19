resource "random_password" "master" {
  length  = 32
  special = false
}

# Password for the non-owner app role. The migrator creates the role with it (APP_DB_PASSWORD).
resource "random_password" "app" {
  length  = 32
  special = false
}

resource "aws_security_group" "db" {
  name_prefix = "${var.name}-db-"
  description = "Postgres access from application services"
  vpc_id      = var.vpc_id
  tags        = merge(var.tags, { Name = "${var.name}-db" })

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_vpc_security_group_ingress_rule" "from_services" {
  count                        = length(var.allowed_security_group_ids)
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = var.allowed_security_group_ids[count.index]
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}

# Statement logging stays off. `pnpm db:migrate` runs `alter role ... password '<APP_DB_PASSWORD>'` on
# every deploy, so `log_statement = ddl` or `all` would write the app role password to the Postgres
# log. `mod` is not a safe choice either: it does not log `alter role` today, but it would the day
# someone moves the statement. `none` is the Postgres default. It is pinned here so a console change
# shows as drift. Change it only after the migrator stops sending the password in SQL text.
resource "aws_db_parameter_group" "this" {
  name_prefix = "${var.name}-"
  family      = "postgres${split(".", var.engine_version)[0]}"
  description = "${var.name} Postgres parameters"

  parameter {
    name  = "log_statement"
    value = "none"
  }

  # By default Postgres repeats the text of a statement that raised an error (level ERROR). A failed
  # `alter role` would then log the password. PANIC means only a crash logs statement text. The cost
  # is that ordinary query errors no longer show the SQL, so debug those from the app logs.
  parameter {
    name  = "log_min_error_statement"
    value = "panic"
  }

  tags = var.tags

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_db_instance" "this" {
  identifier                   = var.name
  engine                       = "postgres"
  engine_version               = var.engine_version
  instance_class               = var.instance_class
  allocated_storage            = var.allocated_storage
  max_allocated_storage        = var.max_allocated_storage
  storage_type                 = "gp3"
  storage_encrypted            = true
  db_name                      = var.database_name
  username                     = var.username
  password                     = random_password.master.result
  db_subnet_group_name         = var.db_subnet_group_name
  parameter_group_name         = aws_db_parameter_group.this.name
  vpc_security_group_ids       = [aws_security_group.db.id]
  publicly_accessible          = false
  multi_az                     = var.multi_az
  backup_retention_period      = var.backup_retention_days
  deletion_protection          = var.deletion_protection
  skip_final_snapshot          = var.skip_final_snapshot
  final_snapshot_identifier    = var.skip_final_snapshot ? null : "${var.name}-final"
  auto_minor_version_upgrade   = true
  performance_insights_enabled = true
  copy_tags_to_snapshot        = true
  apply_immediately            = false
  tags                         = var.tags
}

# Optional read replica in the same region. Postgres replicas take their storage encryption, credentials
# and database from the source, so only sizing, network and parameters are set here. The source needs
# backup_retention_period above 0, which every env sets. Replica lag is alarmed by the monitoring module
# through the replica_identifiers output.
resource "aws_db_instance" "replica" {
  count                        = var.create_read_replica ? 1 : 0
  identifier                   = "${var.name}-replica"
  replicate_source_db          = aws_db_instance.this.identifier
  instance_class               = coalesce(var.replica_instance_class, var.instance_class)
  storage_type                 = "gp3"
  parameter_group_name         = aws_db_parameter_group.this.name
  vpc_security_group_ids       = [aws_security_group.db.id]
  publicly_accessible          = false
  multi_az                     = false
  skip_final_snapshot          = true
  auto_minor_version_upgrade   = true
  performance_insights_enabled = true
  copy_tags_to_snapshot        = true
  apply_immediately            = false
  tags                         = var.tags

  lifecycle {
    precondition {
      condition     = var.backup_retention_days > 0
      error_message = "A read replica needs backup_retention_days above 0 on the source."
    }
  }
}
