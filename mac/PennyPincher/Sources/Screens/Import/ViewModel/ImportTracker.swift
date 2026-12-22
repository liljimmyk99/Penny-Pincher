import Foundation
import Observation

/// Follows the person's running import for the whole signed-in session, so the
/// banner shows on every screen and the progress survives leaving the Import
/// screen. It reads the SSE stream, reconnects if it drops, and reports when
/// the import ends (mac/AGENTS.md, Import).
@MainActor
@Observable
final class ImportTracker {
    enum Banner: Equatable {
        case running(ImportDetail)
        case finished(ImportDetail)
        /// Cancelled by the server's failure, or failed: nothing was saved.
        case stopped(ImportDetail)
    }

    @ObservationIgnored private let api: ImportsAPI
    @ObservationIgnored private let source: ImportEventSource
    @ObservationIgnored private let notifier: FinishNotifier
    @ObservationIgnored private let retryDelay: Duration
    /// Called once when an import ends, so the screens can reload their data.
    @ObservationIgnored var onFinished: @MainActor (ImportDetail) -> Void = { _ in }
    /// The stream-following task; tests await it.
    @ObservationIgnored private(set) var followTask: Task<Void, Never>?

    /// The import being written now, with its latest progress.
    private(set) var running: ImportDetail?
    private(set) var progress: ImportProgress?
    /// The import that ended last, until the person starts another or leaves it.
    private(set) var finished: ImportDetail?
    private var isBannerDismissed = false

    /// Creates the tracker; it follows nothing until `start` or `resume`.
    /// - Parameters:
    ///   - api: Starts, cancels and reads imports.
    ///   - source: Streams an import's progress.
    ///   - notifier: Tells the person an import ended while the app was in the background.
    ///   - retryDelay: How long to wait before reconnecting a dropped stream.
    init(api: ImportsAPI, source: ImportEventSource, notifier: FinishNotifier = .silent,
         retryDelay: Duration = .seconds(2)) {
        self.api = api
        self.source = source
        self.notifier = notifier
        self.retryDelay = retryDelay
    }

    var banner: Banner? {
        if let running { return .running(running) }
        guard let finished, !isBannerDismissed else { return nil }
        switch finished.status {
        case .completed: return .finished(finished)
        case .failed, .cancelled: return .stopped(finished)
        default: return nil
        }
    }

    /// On load: pick up an import that is already running (started before the app opened, or elsewhere).
    func resume() async {
        guard running == nil,
              let summary = try? await api.listImports(status: .running).first,
              let detail = try? await api.getImport(id: summary.id) else { return }
        guard detail.status == .running else { return }
        follow(detail)
    }

    /// Starts an import that is in review, then follows it.
    /// - Parameter detail: The import to start.
    /// - Throws: `APIError` when the server refuses it, for example because another import is
    ///   running.
    func start(_ detail: ImportDetail) async throws(APIError) {
        // Never wait on the system prompt: the import must start whatever the answer.
        Task { await notifier.requestAuthorization() }
        let started = try await api.startImport(id: detail.id)
        finished = nil
        isBannerDismissed = false
        follow(started)
    }

    /// Stops the running import and removes what it added.
    /// Does nothing when none is running. It doesn't notify or show the banner.
    /// - Throws: `APIError` when the server refuses; the import is still followed then.
    func cancel() async throws(APIError) {
        guard let running else { return }
        let cancelled = try await api.cancelImport(id: running.id)
        followTask?.cancel()
        end(cancelled, quiet: true)
    }

    /// Hides the finished or stopped banner. A running import's banner stays.
    func dismissBanner() {
        isBannerDismissed = true
    }

    /// "Import another file": forget the finished import.
    func clearFinished() {
        finished = nil
    }

    /// Undo changes a finished import's status; keep it in step.
    /// - Parameter detail: The import as it is now; another import's is ignored.
    func replaceFinished(_ detail: ImportDetail) {
        if finished?.id == detail.id { finished = detail }
    }

    /// Shows an import as running and starts reading its progress, in place of any other.
    /// - Parameter detail: The running import.
    private func follow(_ detail: ImportDetail) {
        followTask?.cancel()
        running = detail
        progress = detail.progress
        let id = detail.id
        followTask = Task { [weak self] in await self?.run(importID: id) }
    }

    /// Reads progress until the import ends. When the stream drops it checks the import, waits and
    /// reconnects. A refused session stops it.
    /// - Parameter importID: The import to follow.
    private func run(importID: String) async {
        while !Task.isCancelled {
            do {
                for try await event in source.events(importID: importID) {
                    switch event {
                    case .progress(let update): progress = update
                    case .finished(let detail): end(detail, quiet: false); return
                    }
                }
            } catch let error as APIError where error.isSessionError {
                return
            } catch {
                // The connection dropped: fall through, check the import, reconnect.
            }
            guard !Task.isCancelled else { return }
            try? await Task.sleep(for: retryDelay)
            if let detail = try? await api.getImport(id: importID), detail.status != .running {
                end(detail, quiet: false)
                return
            }
        }
    }

    /// Moves from running to finished and tells the screens to reload.
    /// - Parameters:
    ///   - detail: The import as it ended.
    ///   - quiet: True when the person cancelled it here: no banner and no notification.
    private func end(_ detail: ImportDetail, quiet: Bool) {
        running = nil
        progress = nil
        finished = detail
        isBannerDismissed = quiet
        onFinished(detail)
        guard !quiet else { return }
        let (title, body) = Self.notification(for: detail)
        Task { await notifier.notify(title, body) }
    }

    /// The notification for an import that ended.
    /// - Parameter detail: The import.
    /// - Returns: Its localized title and body.
    static func notification(for detail: ImportDetail) -> (String, String) {
        switch detail.status {
        case .completed:
            (String(localized: "import.notify.finished.title"),
             String(localized: "import.notify.finished.body \(detail.summary.entriesImported) \(detail.summary.fileName)"))
        default:
            (String(localized: "import.notify.stopped.title"),
             String(localized: "import.notify.stopped.body \(detail.summary.fileName)"))
        }
    }

    #if DEBUG
    /// Stops following without ending the import, so a test leaves no task behind.
    func cancelFollowingForTests() { followTask?.cancel() }

    /// Shows an import as running, for previews.
    /// - Parameter detail: The made-up import.
    func preview(running detail: ImportDetail) {
        running = detail
        progress = detail.progress
    }

    /// Shows an import as finished, for previews.
    /// - Parameter detail: The made-up import.
    func preview(finished detail: ImportDetail) {
        finished = detail
    }
    #endif
}
