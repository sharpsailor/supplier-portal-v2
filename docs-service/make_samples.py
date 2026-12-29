"""Writes the template and three filled samples. Run again after changing the columns."""
from openpyxl import Workbook

TEMPLATE = ["Part Number", "Material", "Process", "Overhead", "Tooling", "Logistics", "Margin", "Total Unit Price", "Currency"]


def save(name, *rows):
    book = Workbook()
    sheet = book.active
    sheet.title = "Cost breakdown"
    for row in rows:
        sheet.append(row)
    book.save(f"samples/{name}.xlsx")


save("template", TEMPLATE, ["PART-001"])
save("clean", TEMPLATE, ["PART-001", 40, 25, 10, 5, 8, 12, 100, "USD"])
# re-ordered and renamed, with a title above the table
save(
    "reordered",
    ["Acme Brakes quotation"],
    [],
    ["Part No.", "Total (Unit Price)", "Curr.", "Raw Material Cost", "Processing Cost", "Overheads", "Tool Cost", "Freight", "Profit"],
    ["PART-001", 100, "USD", 40, 25, 10, 5, 8, 12],
)
# first row: total does not add up, wrong currency. Second row: values missing.
save(
    "messy",
    TEMPLATE,
    ["PART-001", 40, 25, 10, 5, 8, 12, 130, "EUR"],
    ["PART-002", None, 20, 8, "TBD", 6, 9, 70, "USD"],
)
