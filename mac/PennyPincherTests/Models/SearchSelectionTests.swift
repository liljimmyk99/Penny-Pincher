import Testing
@testable import PennyPincher

@Suite("Search selection")
struct SearchSelectionTests {
    /// Names an entry.
    /// - Parameters:
    ///   - kind: Expense or income.
    ///   - id: The number used as its id.
    /// - Returns: The reference.
    private func ref(_ kind: SearchKind, _ id: Int) -> SearchRef { SearchRef(kind: kind, id: "\(id)") }

    @Test("Toggling picks and unpicks, and entries of both kinds are mixed")
    func toggle() {
        var selection = SearchSelection.empty
        selection.toggle(ref(.expense, 1))
        #expect(selection.count == 1 && !selection.isMixed)
        selection.toggle(ref(.income, 1))
        #expect(selection.count == 2 && selection.isMixed)
        selection.toggle(ref(.expense, 1))
        #expect(selection.kinds == [.income] && !selection.isMixed)
    }

    @Test("The same id as an expense and as income are different entries")
    func idsPerKind() {
        var selection = SearchSelection.empty
        selection.toggle(ref(.expense, 1))
        #expect(!selection.contains(ref(.income, 1)))
    }

    @Test("A page is picked together, and unpicked when all of it was picked")
    func page() {
        let page = (0..<5).map { ref(.expense, $0) }
        var selection = SearchSelection.empty
        selection.togglePage(page)
        #expect(selection.count == 5)
        selection.togglePage(page)
        #expect(selection.isEmpty)
    }

    @Test("At most 1,000 entries of a kind are picked")
    func limit() {
        var selection = SearchSelection.empty
        let page = (0..<1_005).map { ref(.expense, $0) }
        let toggled1 = selection.togglePage(page)
        #expect(toggled1 == false)
        #expect(selection.count == SearchSelection.maxPerKind)
        let toggled2 = selection.toggle(ref(.expense, 5_000))
        #expect(toggled2 == false)
        let toggled3 = selection.toggle(ref(.income, 1))
        #expect(toggled3)
    }

    @Test("All matching is a filter target that knows what it can match")
    func allMatching() {
        var filter = SearchFilter()
        filter.categoryID = "c1"
        var selection = SearchSelection.empty
        selection.selectAllMatching(filter: filter, count: 300, kinds: filter.matchableKinds)
        #expect(selection.count == 300 && selection.isAllMatching && !selection.isMixed)
        #expect(selection.contains(ref(.expense, 99)))
        #expect(selection.target == .filter(filter))
    }

    @Test("Leaving all matching keeps the loaded entries")
    func leave() {
        var selection = SearchSelection.empty
        selection.selectAllMatching(filter: SearchFilter(), count: 300, kinds: SearchKind.allCases)
        selection.leaveAllMatching(keeping: (0..<3).map { ref(.expense, $0) })
        #expect(!selection.isAllMatching && selection.count == 3)
    }

    @Test("An explicit target names its ids")
    func target() {
        var selection = SearchSelection.empty
        selection.toggle(ref(.income, 2))
        selection.toggle(ref(.expense, 1))
        #expect(selection.target == .entries([ref(.expense, 1), ref(.income, 2)]))
    }

    @Test("Which kinds a filter can match", arguments: [
        (SearchFilter(), 2), (SearchFilter(categoryID: "c"), 1), (SearchFilter(sourceID: "s"), 1),
        (SearchFilter(categoryID: "c", sourceID: "s"), 2), (SearchFilter(refundsOnly: true), 1), (SearchFilter(kind: .income), 1)
    ])
    func kinds(filter: SearchFilter, count: Int) {
        #expect(filter.matchableKinds.count == count)
    }
}
