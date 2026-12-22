package imports

import (
	"encoding/json"
	"strings"

	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// Revalidator checks a row's cells again with the same rules as Parse, so a
// row edited during review is held to exactly what an upload is. Build one per
// request: it holds the user's category and income source names.
type Revalidator struct{ c *checker }

// NewRevalidator returns a Revalidator for the user's current names. lk holds them; names are
// matched ignoring case.
func NewRevalidator(lk Lookups) *Revalidator {
	return &Revalidator{c: &checker{categories: fold(lk.Categories), sources: fold(lk.Sources)}}
}

// Cell positions in the template's column order.
const (
	// Expenses: Date, Category, Merchant, Amount, Note.
	ExpenseDate, ExpenseCategory, ExpenseMerchant, ExpenseAmount, ExpenseNote = 0, 1, 2, 3, 4
	// Income: Date, Source, Gross, Gross taxable, Net, Note.
	IncomeDate, IncomeSource, IncomeGross, IncomeTaxable, IncomeNet, IncomeNote = 0, 1, 2, 3, 4, 5
)

// Width is the number of cells in a row of the sheet. Anything but store.SheetIncome means the
// Expenses sheet.
func Width(sheet string) int {
	if sheet == store.SheetIncome {
		return len(IncomeHeaders)
	}
	return len(ExpenseHeaders)
}

// Check returns the row parsed from cells (padded or cut to the sheet's width,
// trimmed) with its issues. Sheet, Ready and Cells are set; RowNumber, Original
// and the marks are the caller's. Cell values are never logged. sheet is store.SheetExpenses or
// store.SheetIncome, and Ready is true when there are no issues.
func (r *Revalidator) Check(sheet string, cells []string) (store.ImportRow, []store.ImportIssue) {
	headers := ExpenseHeaders
	if sheet == store.SheetIncome {
		headers = IncomeHeaders
	}
	vals := make([]string, len(headers))
	for i := range vals {
		if i < len(cells) {
			vals[i] = strings.TrimSpace(cells[i])
		}
	}
	var (
		row    store.ImportRow
		issues []store.ImportIssue
	)
	if sheet == store.SheetIncome {
		row, issues = r.c.income(vals, headers, 0)
	} else {
		row, issues = r.c.expense(vals, headers, 0)
	}
	row.Sheet = sheet
	row.Ready = len(issues) == 0
	b, _ := json.Marshal(vals)
	s := string(b)
	row.Cells = &s
	for i := range issues {
		issues[i].Sheet = sheet
	}
	return row, issues
}
