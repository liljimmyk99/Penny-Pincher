package http

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"

	"github.com/xuri/excelize/v2"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/imports"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// Column headers. Amounts come twice: the integer cents (exact, what every
// other part of the app uses) and a formatted column for reading, in the
// user's currency symbol and number format (#256).
var (
	expenseHeaders = []string{"ID", "Date", "Category", "Merchant", "Amount (cents)", "Amount (formatted)",
		"Type", "Note", "Refund of expense ID", "Confirmed", "Labels"}
	incomeHeaders = []string{"ID", "Date", "Source", "Gross (cents)", "Gross taxable (cents)", "Net (cents)",
		"Gross (formatted)", "Gross taxable (formatted)", "Net (formatted)", "Note", "Confirmed"}
)

// exportFormat is how the export renders the formatted amounts and, in
// Excel, how date cells display. Dates in CSV stay YYYY-MM-DD so a file can
// be read back the same way everywhere.
type exportFormat struct {
	symbol, group, decimal string
	dateNumFmt             string // Excel number format for date cells
}

// exportFormatFor returns the format for the preferences p. Unknown values fall back to 1,234.56
// and mm/dd/yyyy.
func exportFormatFor(p store.Preferences) exportFormat {
	f := exportFormat{symbol: p.CurrencySymbol, group: ",", decimal: "."}
	switch p.NumberFormat {
	case "dot_comma":
		f.group, f.decimal = ".", ","
	case "space_comma":
		f.group, f.decimal = "\u202f", "," // narrow no-break space, as on the web
	}
	f.dateNumFmt = map[string]string{"dmy": "dd/mm/yyyy", "iso": "yyyy-mm-dd"}[p.DateFormat]
	if f.dateNumFmt == "" {
		f.dateNumFmt = "mm/dd/yyyy"
	}
	return f
}

// ExportData implements GET /v1/export. The file is built in memory, so any
// failure still yields a clean 500 instead of a truncated download. req holds the file type and an
// optional inclusive date range. It returns an .xlsx workbook, or a .zip of two CSV files, as an
// attachment; a bad type or range is a 400.
func (s *Server) ExportData(ctx context.Context, req api.ExportDataRequestObject) (api.ExportDataResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	p := req.Params
	if !p.Format.Valid() {
		return api.ExportData400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(
			validationError(&store.ValidationError{Field: "format", Issue: "must be csv or xlsx"}))}, nil
	}
	var r store.ExportRange
	if p.From != nil {
		r.From = dateString(*p.From)
	}
	if p.To != nil {
		r.To = dateString(*p.To)
	}

	prefs, err := s.preferences.Get(ctx, uid)
	if err != nil {
		return nil, err
	}
	fmtr := exportFormatFor(prefs)

	var (
		buf  bytes.Buffer
		name = "penny-pincher-export"
	)
	if p.Format == api.Xlsx {
		err = writeXLSX(ctx, &buf, s.export, uid, r, fmtr)
	} else {
		err = writeCSVZip(ctx, &buf, s.export, uid, r, fmtr)
	}
	var ve *store.ValidationError
	if errors.As(err, &ve) {
		return api.ExportData400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	}
	if err != nil {
		return nil, err
	}

	ext := map[api.ExportDataParamsFormat]string{api.Xlsx: ".xlsx", api.Csv: ".zip"}[p.Format]
	cd := `attachment; filename="` + name + ext + `"`
	hdr := api.ExportData200ResponseHeaders{ContentDisposition: &cd}
	n := int64(buf.Len())
	if p.Format == api.Xlsx {
		return api.ExportData200ApplicationvndOpenxmlformatsOfficedocumentSpreadsheetmlSheetResponse{Body: &buf, Headers: hdr, ContentLength: n}, nil
	}
	return api.ExportData200ApplicationzipResponse{Body: &buf, Headers: hdr, ContentLength: n}, nil
}

// writeCSVZip writes a zip with expenses.csv and income.csv to w. The entries are uid's in the
// range r, read from e, and fm formats the amounts. A bad range is a validation error.
func writeCSVZip(ctx context.Context, w io.Writer, e store.Export, uid int64, r store.ExportRange, fm exportFormat) error {
	zw := zip.NewWriter(w)
	f, err := zw.Create("expenses.csv")
	if err != nil {
		return err
	}
	cw := csv.NewWriter(f)
	_ = cw.Write(expenseHeaders)
	if err := e.Expenses(ctx, uid, r, func(x store.ExportExpense) error {
		return cw.Write(textRow(expenseCells(x, fm)))
	}); err != nil {
		return err
	}
	cw.Flush()
	if err := cw.Error(); err != nil {
		return err
	}
	f, err = zw.Create("income.csv")
	if err != nil {
		return err
	}
	cw = csv.NewWriter(f)
	_ = cw.Write(incomeHeaders)
	if err := e.Income(ctx, uid, r, func(x store.ExportIncome) error {
		return cw.Write(textRow(incomeCells(x, fm)))
	}); err != nil {
		return err
	}
	cw.Flush()
	if err := cw.Error(); err != nil {
		return err
	}
	return zw.Close()
}

// writeXLSX writes a workbook with Expenses and Income sheets to w. The entries are uid's in the
// range r, read from e, and fm formats the amounts and dates. A bad range is a validation error.
func writeXLSX(ctx context.Context, w io.Writer, e store.Export, uid int64, r store.ExportRange, fm exportFormat) error {
	f := excelize.NewFile()
	defer f.Close()
	dateStyle, err := f.NewStyle(&excelize.Style{CustomNumFmt: &fm.dateNumFmt})
	if err != nil {
		return err
	}
	const exp, inc = "Expenses", "Income"
	if err := f.SetSheetName("Sheet1", exp); err != nil {
		return err
	}
	if _, err := f.NewSheet(inc); err != nil {
		return err
	}
	// fill writes the headers row and then the rows each adds to the sheet.
	fill := func(sheet string, headers []string, each func(add func([]any) error) error) error {
		sw, err := f.NewStreamWriter(sheet)
		if err != nil {
			return err
		}
		row := 1
		// add writes cells as the sheet's next row.
		add := func(cells []any) error {
			ref, err := excelize.CoordinatesToCellName(1, row)
			if err != nil {
				return err
			}
			row++
			return sw.SetRow(ref, cells)
		}
		hs := make([]any, len(headers))
		for i, h := range headers {
			hs[i] = h
		}
		if err := add(hs); err != nil {
			return err
		}
		if err := each(add); err != nil {
			return err
		}
		return sw.Flush()
	}
	if err := fill(exp, expenseHeaders, func(add func([]any) error) error {
		return e.Expenses(ctx, uid, r, func(x store.ExportExpense) error { return add(sheetRow(expenseCells(x, fm), dateStyle)) })
	}); err != nil {
		return err
	}
	if err := fill(inc, incomeHeaders, func(add func([]any) error) error {
		return e.Income(ctx, uid, r, func(x store.ExportIncome) error { return add(sheetRow(incomeCells(x, fm), dateStyle)) })
	}); err != nil {
		return err
	}
	return f.Write(w)
}

// cell is a value that is either a number (integer cents, ids) or text.
type cell struct {
	n     int64
	s     string
	text  bool
	exact bool // generated text (dates, formatted amounts): never escaped
	date  bool // a YYYY-MM-DD date: text in CSV, a real date cell in Excel
}

// num returns a number cell, for ids and cents. n is the value.
func num(n int64) cell { return cell{n: n} }

// str returns a cell for text the user typed, which is escaped when written. s is that text.
func str(s string) cell { return cell{s: s, text: true} }

// blank returns an empty text cell.
func blank() cell { return cell{text: true} }

// plain returns a cell for text the server generated, written as it is. s is that text.
func plain(s string) cell { return cell{s: s, text: true, exact: true} }

// yesNo returns a cell saying "yes" or "no" for b.
func yesNo(b bool) cell { return plain(map[bool]string{true: "yes", false: "no"}[b]) }

// date returns a date cell for s, in YYYY-MM-DD.
func date(s string) cell { return cell{s: s, text: true, exact: true, date: true} }

// expenseCells returns x's cells in the order of expenseHeaders, with fm formatting the amount.
func expenseCells(x store.ExportExpense, fm exportFormat) []cell {
	ref := blank()
	if x.RefundedExpenseID != nil {
		ref = num(*x.RefundedExpenseID)
	}
	return []cell{num(x.ID), date(x.Date), str(x.Category), str(x.Merchant), num(x.AmountCents),
		plain(fm.money(x.AmountCents)), plain(x.Type), str(x.Note), ref, yesNo(x.Confirmed), str(x.Labels)}
}

// incomeCells returns x's cells in the order of incomeHeaders, with fm formatting the amounts.
func incomeCells(x store.ExportIncome, fm exportFormat) []cell {
	return []cell{num(x.ID), date(x.Date), str(x.Source), num(x.GrossCents), num(x.GrossTaxableCents), num(x.NetCents),
		plain(fm.money(x.GrossCents)), plain(fm.money(x.GrossTaxableCents)), plain(fm.money(x.NetCents)),
		str(x.Note), yesNo(x.Confirmed)}
}

// textRow renders cells for CSV. cs are the cells of one row. Text the user typed goes through
// safeText.
func textRow(cs []cell) []string {
	out := make([]string, len(cs))
	for i, c := range cs {
		switch {
		case !c.text:
			out[i] = strconv.FormatInt(c.n, 10)
		case c.exact:
			out[i] = c.s
		default:
			out[i] = safeText(c.s)
		}
	}
	return out
}

// sheetRow renders cells for Excel: numbers stay numeric, and dates are real
// date cells shown in the user's date format. cs are the cells of one row and dateStyle the
// workbook's style id for dates. Text the user typed goes through safeText.
func sheetRow(cs []cell, dateStyle int) []any {
	out := make([]any, len(cs))
	for i, c := range cs {
		switch {
		case c.date:
			if t, err := time.Parse(time.DateOnly, c.s); err == nil {
				out[i] = excelize.Cell{StyleID: dateStyle, Value: t}
			} else {
				out[i] = c.s
			}
		case !c.text:
			out[i] = c.n
		case c.exact:
			out[i] = c.s
		default:
			out[i] = safeText(c.s)
		}
	}
	return out
}

// safeText stops spreadsheet formula injection; see imports.SafeText. s is the text the user typed.
func safeText(s string) string { return imports.SafeText(s) }

// money renders integer cents in the user's symbol and separators, without
// floats: 1234567 is "$12,345.67", "€12.345,67" or "$12 345,67". A refund
// leads with "-" ("-$2.34"). c is the amount in cents.
func (fm exportFormat) money(c int64) string {
	sign := ""
	u := uint64(c)
	if c < 0 {
		sign = "-"
		u = -u
	}
	whole := strconv.FormatUint(u/100, 10)
	var b strings.Builder
	for i, d := range whole {
		if i > 0 && (len(whole)-i)%3 == 0 {
			b.WriteString(fm.group)
		}
		b.WriteRune(d)
	}
	return fmt.Sprintf("%s%s%s%s%02d", sign, fm.symbol, b.String(), fm.decimal, u%100)
}
