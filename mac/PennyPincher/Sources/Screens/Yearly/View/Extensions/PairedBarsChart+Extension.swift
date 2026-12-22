import Charts
import SwiftUI

extension PairedBarsChart {
    /// A tap on the chart: passes the id of the month in that column to `onSelect`.
    /// - Parameters:
    ///   - location: Where the tap landed, in the chart.
    ///   - proxy: Turns a position into a month's label.
    ///   - geometry: Finds the plot inside the chart.
    func select(at location: CGPoint, proxy: ChartProxy, geometry: GeometryProxy) {
        guard let frame = proxy.plotFrame else { return }
        let x = location.x - geometry[frame].origin.x
        if let label: String = proxy.value(atX: x), let item = items.first(where: { $0.label == label }) {
            onSelect(item.id)
        }
    }
}
