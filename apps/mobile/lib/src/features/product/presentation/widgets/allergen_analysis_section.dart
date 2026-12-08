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
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Semantics(
            header: true,
            child: Text(t.allergens, style: theme.textTheme.titleLarge),
          ),
          const SizedBox(height: 8),
          if (result != null)
            _AnalysisResult(analysis: result)
          else if (failure != null) ...[
            _StatusText(text: t.allergenFailure(failure)),
            if (_canRetry(failure))
              TextButton(
                onPressed: onRetry,
                child: Text(t.pick(ru: 'Повторить анализ', kk: 'Қайта талдау')),
              ),
          ] else
            Row(
              children: [
                const SizedBox.square(
                  dimension: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
                const SizedBox(width: 10),
                Expanded(child: _StatusText(text: t.allergenLoading)),
              ],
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

class _StatusText extends StatelessWidget {
  const _StatusText({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Text(text, style: Theme.of(context).textTheme.titleSmall),
  );
}

class _AnalysisResult extends StatelessWidget {
  const _AnalysisResult({required this.analysis});

  final AllergenAnalysis analysis;

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    final coverage = analysis.coverage;
    final inputNote = t.allergenInputNote(coverage.input);
    final small = Theme.of(context).textTheme.bodySmall;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _StatusText(text: t.allergenStatus(analysis)),
        for (final reason in analysis.reasons) ...[
          const SizedBox(height: 4),
          Text(t.allergenReason(reason)),
        ],
        if (inputNote != null) ...[const SizedBox(height: 4), Text(inputNote)],
        for (final finding in analysis.findings) _FindingTile(finding: finding),
        const SizedBox(height: 10),
        Text(t.allergenCategoryCoverage, style: small),
        Text(
          coverage.categoryIds.map(t.allergenCategory).join(', '),
          style: small,
        ),
        const SizedBox(height: 6),
        Text(t.allergenLanguageCoverage, style: small),
        Text(
          coverage.languageCapabilities
              .map((item) => t.allergenLanguage(item.language))
              .join(', '),
          style: small,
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
    final (icon, color) = switch (finding.statement) {
      AllergenStatement.direct => (
        Icons.info_outline,
        theme.colorScheme.primary,
      ),
      AllergenStatement.precautionary => (
        Icons.warning_amber_rounded,
        AppColors.warning,
      ),
      AllergenStatement.ambiguous => (
        Icons.help_outline,
        theme.colorScheme.onSurfaceVariant,
      ),
    };
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      childrenPadding: const EdgeInsets.only(bottom: 10),
      expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
      leading: Icon(icon, color: color),
      title: Text(t.allergenCategory(finding.categoryId)),
      subtitle: Text(t.allergenStatement(finding.statement)),
      children: [
        Text(t.allergenEvidence, style: theme.textTheme.titleSmall),
        for (final evidence in finding.evidence)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  t.allergenEvidenceRole(evidence.role),
                  style: theme.textTheme.labelMedium,
                ),
                Text(
                  t.allergenEvidenceSource(evidence.field),
                  style: theme.textTheme.bodySmall,
                ),
                SelectableText(evidence.quote),
              ],
            ),
          ),
      ],
    );
  }
}
