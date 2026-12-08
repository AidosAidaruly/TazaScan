import 'package:flutter/material.dart';
import 'package:project/src/core/errors/app_exception.dart';
import 'package:project/src/core/localization/taza_localizations.dart';
import 'package:project/src/core/theme/app_colors.dart';
import 'package:project/src/core/widgets/taza_surface_card.dart';
import 'package:project/src/features/product/domain/entities/allergen_analysis.dart';
import 'package:project/src/features/product/presentation/widgets/allergen_analysis_localization.dart';

class AllergenAnalysisSection extends StatelessWidget {
  const AllergenAnalysisSection({
    required this.analysis,
    required this.error,
    required this.onRetry,
    super.key,
  });

  final AllergenAnalysis? analysis;
  final AppException? error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    final theme = Theme.of(context);
    final result = analysis;
    final failure = error;
    return TazaSurfaceCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Text(t.allergens, style: theme.textTheme.titleLarge),
          ),
          const SizedBox(height: 12),
          if (result != null)
            _AnalysisResult(analysis: result)
          else if (failure != null) ...[
            _Summary(
              icon: Icons.cloud_off_outlined,
              title: t.allergenUnavailable,
              description: t.allergenFailure(failure),
              color: theme.colorScheme.onSurfaceVariant,
            ),
            if (_canRetry(failure))
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(
                  onPressed: onRetry,
                  child: Text(
                    t.pick(ru: 'Повторить анализ', kk: 'Қайта талдау'),
                  ),
                ),
              ),
          ] else
            Semantics(
              liveRegion: true,
              child: Row(
                children: [
                  const SizedBox.square(
                    dimension: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                  const SizedBox(width: 10),
                  Expanded(child: Text(t.allergenLoading)),
                ],
              ),
            ),
          const SizedBox(height: 10),
          Text(
            t.allergenPackagingReminder,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ],
      ),
    );
  }

  bool _canRetry(AppException error) => switch (error) {
    NetworkException() || RequestTimeoutException() => true,
    ServerException(
      kind: ApiErrorKind.serverUnavailable,
      :final operationalError,
    ) =>
      operationalError?.retryable ?? true,
    _ => false,
  };
}

class _Summary extends StatelessWidget {
  const _Summary({
    required this.icon,
    required this.title,
    required this.description,
    required this.color,
  });

  final IconData icon;
  final String title;
  final String description;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Semantics(
      liveRegion: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14),
          color: color.withValues(alpha: 0.09),
        ),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                icon,
                size: 20,
                color: Color.alphaBlend(
                  color.withValues(alpha: 0.65),
                  colors.onSurface,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: theme.textTheme.titleSmall),
                    const SizedBox(height: 3),
                    Text(
                      description,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: colors.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _AnalysisResult extends StatelessWidget {
  const _AnalysisResult({required this.analysis});

  final AllergenAnalysis analysis;

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    final colors = Theme.of(context).colorScheme;
    final hasFindings = analysis.findings.isNotEmpty;
    final needsReview = analysis.status == AllergenAnalysisStatus.needsReview;
    final summary = switch (analysis.status) {
      _ when hasFindings => _Summary(
        icon: Icons.manage_search_rounded,
        title: t.allergenMentionsFound,
        description: t.allergenMentionedCategories(
          analysis.findings.map((finding) => finding.categoryId).toSet().length,
        ),
        color: colors.onSurfaceVariant,
      ),
      AllergenAnalysisStatus.completed => _Summary(
        icon: Icons.search_off_rounded,
        title: t.allergenEmptyResult,
        description: t.allergenEmptyCaution,
        color: colors.onSurfaceVariant,
      ),
      AllergenAnalysisStatus.needsReview => _Summary(
        icon: Icons.warning_amber_rounded,
        title: t.allergenReviewHeading,
        description: t.allergenReviewNote,
        color: AppColors.warning,
      ),
      AllergenAnalysisStatus.insufficientData => _Summary(
        icon: Icons.description_outlined,
        title: t.allergenInsufficientData,
        description: t.allergenReason(analysis.reasons.first),
        color: colors.onSurfaceVariant,
      ),
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        summary,
        if (hasFindings) const SizedBox(height: 6),
        for (final finding in analysis.findings) _FindingTile(finding: finding),
        if (hasFindings && needsReview) ...[
          const SizedBox(height: 8),
          _Summary(
            icon: Icons.warning_amber_rounded,
            title: t.allergenReviewHeading,
            description: t.allergenReviewNote,
            color: AppColors.warning,
          ),
        ],
        const SizedBox(height: 6),
        _AnalysisDetails(analysis: analysis),
      ],
    );
  }
}

class _AnalysisDetails extends StatelessWidget {
  const _AnalysisDetails({required this.analysis});

  final AllergenAnalysis analysis;

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    final theme = Theme.of(context);
    final coverage = analysis.coverage;
    final inputNote = t.allergenInputNote(coverage.input);
    final detailStyle = theme.textTheme.bodySmall?.copyWith(
      color: theme.colorScheme.onSurfaceVariant,
    );
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      childrenPadding: const EdgeInsets.only(bottom: 8),
      expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
      shape: const Border(),
      collapsedShape: const Border(),
      dense: true,
      title: Text(t.allergenDetails, style: theme.textTheme.titleSmall),
      subtitle: Text(
        t.allergenCoverageSummary(coverage.categoryIds.toSet().length),
        style: detailStyle,
      ),
      children: [
        Text(t.allergenCategoryCoverage, style: theme.textTheme.labelMedium),
        Text(
          coverage.categoryIds.map(t.allergenCategory).join(', '),
          style: detailStyle,
        ),
        const SizedBox(height: 8),
        Text(t.allergenLanguageCoverage, style: theme.textTheme.labelMedium),
        Text(
          coverage.languageCapabilities
              .map((item) => t.allergenLanguage(item.language))
              .join(', '),
          style: detailStyle,
        ),
        if (analysis.mode == AllergenAnalysisMode.rules) ...[
          const SizedBox(height: 8),
          Text(t.allergenRulesDescription, style: detailStyle),
        ],
        if (inputNote != null) ...[
          const SizedBox(height: 8),
          Text(inputNote, style: detailStyle),
        ],
        for (final reason in analysis.reasons)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(t.allergenReason(reason), style: detailStyle),
          ),
      ],
    );
  }
}

class _FindingTile extends StatelessWidget {
  const _FindingTile({required this.finding});

  final AllergenFinding finding;

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final icon = switch (finding.categoryId.value) {
      'milk' => Icons.local_drink_outlined,
      'egg' => Icons.egg_outlined,
      'soy' => Icons.eco_outlined,
      'gluten_cereals' => Icons.grass_outlined,
      'peanut' => Icons.restaurant_menu_outlined,
      _ => Icons.label_outline,
    };
    final accent = switch (finding.statement) {
      AllergenStatement.direct => AppColors.error,
      AllergenStatement.precautionary => AppColors.warning,
      AllergenStatement.ambiguous => colors.onSurfaceVariant,
    };
    final foreground = Color.alphaBlend(
      accent.withValues(alpha: 0.55),
      colors.onSurface,
    );
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      childrenPadding: const EdgeInsets.only(bottom: 8),
      expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
      shape: const Border(),
      collapsedShape: const Border(),
      dense: true,
      leading: DecoratedBox(
        decoration: BoxDecoration(
          color: accent.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Padding(
          padding: const EdgeInsets.all(8),
          child: Icon(icon, size: 19, color: foreground),
        ),
      ),
      title: Text(
        t.allergenCategory(finding.categoryId),
        style: theme.textTheme.titleSmall,
      ),
      subtitle: Text(
        t.allergenStatement(finding.statement),
        style: theme.textTheme.bodySmall?.copyWith(color: foreground),
      ),
      children: [
        Text(t.allergenEvidence, style: theme.textTheme.labelLarge),
        for (final evidence in finding.evidence)
          _EvidenceQuote(evidence: evidence),
      ],
    );
  }
}

class _EvidenceQuote extends StatelessWidget {
  const _EvidenceQuote({required this.evidence});

  final AllergenEvidence evidence;

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: colors.onSurface.withValues(alpha: 0.045),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                t.allergenEvidenceRole(evidence.role),
                style: theme.textTheme.labelMedium,
              ),
              const SizedBox(height: 2),
              SelectableText(evidence.quote, style: theme.textTheme.bodyMedium),
              const SizedBox(height: 3),
              Text(
                t.allergenEvidenceSource(evidence.field),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: colors.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
