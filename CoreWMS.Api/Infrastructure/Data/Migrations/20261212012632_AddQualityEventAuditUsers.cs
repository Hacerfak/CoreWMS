using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CoreWMS.Api.Infrastructure.Data.Migrations;

/// <inheritdoc />
public partial class _20261212012632_AddQualityEventAuditUsers : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(
            name: "HeldByUserId",
            table: "QualityEvents",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "HeldByUserName",
            table: "QualityEvents",
            type: "character varying(150)",
            maxLength: 150,
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "ReleasedByUserId",
            table: "QualityEvents",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "ReleasedByUserName",
            table: "QualityEvents",
            type: "character varying(150)",
            maxLength: 150,
            nullable: true);

        migrationBuilder.CreateIndex(
            name: "IX_QualityEvents_HeldByUserId",
            table: "QualityEvents",
            column: "HeldByUserId");

        migrationBuilder.CreateIndex(
            name: "IX_QualityEvents_ReleasedByUserId",
            table: "QualityEvents",
            column: "ReleasedByUserId");

        migrationBuilder.AddForeignKey(
            name: "FK_QualityEvents_Users_HeldByUserId",
            table: "QualityEvents",
            column: "HeldByUserId",
            principalTable: "Users",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);

        migrationBuilder.AddForeignKey(
            name: "FK_QualityEvents_Users_ReleasedByUserId",
            table: "QualityEvents",
            column: "ReleasedByUserId",
            principalTable: "Users",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_QualityEvents_Users_HeldByUserId",
            table: "QualityEvents");

        migrationBuilder.DropForeignKey(
            name: "FK_QualityEvents_Users_ReleasedByUserId",
            table: "QualityEvents");

        migrationBuilder.DropIndex(
            name: "IX_QualityEvents_HeldByUserId",
            table: "QualityEvents");

        migrationBuilder.DropIndex(
            name: "IX_QualityEvents_ReleasedByUserId",
            table: "QualityEvents");

        migrationBuilder.DropColumn(
            name: "HeldByUserId",
            table: "QualityEvents");

        migrationBuilder.DropColumn(
            name: "HeldByUserName",
            table: "QualityEvents");

        migrationBuilder.DropColumn(
            name: "ReleasedByUserId",
            table: "QualityEvents");

        migrationBuilder.DropColumn(
            name: "ReleasedByUserName",
            table: "QualityEvents");
    }
}
