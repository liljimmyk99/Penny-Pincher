import Foundation

/// One changed entry in the preview, as before and after text.
struct BulkEditPreviewLine: Identifiable, Equatable {
    var id: SearchRef
    var before: String
    var after: String
}
