import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:project/src/core/errors/app_exception.dart';
import 'package:project/src/core/localization/taza_localizations.dart';
import 'package:project/src/features/product/data/models/allergen_analysis_model.dart';
import 'package:project/src/features/product/domain/entities/allergen_analysis.dart';
import 'package:project/src/features/product/domain/repositories/allergen_analysis_repository.dart';
import 'package:project/src/features/product/domain/services/product_service.dart';
import 'package:project/src/features/product/presentation/screens/product_details_screen.dart';
import 'package:project/src/features/product/presentation/widgets/allergen_analysis_section.dart';
import 'package:project/src/features/product/presentation/widgets/halal_check_card.dart';
import 'package:project/src/features/product/presentation/widgets/product_hero_card.dart';
import 'package:project/src/features/product/presentation/widgets/product_nutrition_section.dart';
import 'package:project/src/features/product/presentation/widgets/product_score_summary_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../test_product_factory.dart';
import '../allergen_analysis_fixture.dart';
import 'product_details_screen_test.dart' show FakeProductRepository;

const _limitedEmpty =
    'В пределах поддерживаемого анализа упоминания аллергенов не обнаружены.';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets(
    'loads independently and issues one request on product rebuilds',
    (tester) async {
      final repository = _ControlledRepository();
      await _pumpDetails(tester, repository);
      expect(find.byType(ProductHeroCard), findsOneWidget);
      await _reachAnalysis(tester);
      expect(find.text('Анализируем состав…'), findsOneWidget);
      await _pumpDetails(tester, repository);
      expect(repository.calls, [allergenProductId]);
      repository.requests.single.complete(
        emptyAllergenAnalysis(allergenProductId),
      );
      await tester.pumpAndSettle();
      expect(find.text(_limitedEmpty), findsOneWidget);
      expect(
        find.text('Аллергены всё равно могут присутствовать.'),
        findsOneWidget,
      );
      expect(find.byIcon(Icons.search_off_rounded), findsOneWidget);
      expect(find.textContaining('без аллергенов'), findsNothing);
      expect(find.textContaining('безопас'), findsNothing);
    },
  );

  testWidgets(
    'displays completed findings with response-derived categories and languages',
    (tester) async {
      final repository = _ControlledRepository();
      await _pumpDetails(tester, repository);
      final response = allergenResponse(findings: [allergenFinding()]);
      final data = response['data'] as Map<String, dynamic>;
      final coverage = data['coverage'] as Map<String, dynamic>;
      coverage['categoryIds'] = ['milk', 'future_category'];
      coverage['languageCapabilities'] = [
        {'language': 'en', 'coverage': 'limited'},
      ];
      repository.requests.single.complete(
        AllergenAnalysisModel.fromResponse(response),
      );
      await _reachAnalysis(tester);
      expect(find.text('Найдены упоминания аллергенов'), findsOneWidget);
      expect(find.text('Упоминание в составе'), findsOneWidget);
      expect(find.byIcon(Icons.local_drink_outlined), findsOneWidget);
      expect(find.text('Категории в охвате анализа (2)'), findsOneWidget);
      expect(find.text('Категории с упоминаниями (1)'), findsOneWidget);
      expect(find.text('Молоко, Категория без перевода'), findsNothing);
      expect(find.text('английский'), findsNothing);
      await _expand(tester, 'Подробнее об анализе');
      expect(find.text('Молоко, Категория без перевода'), findsOneWidget);
      expect(find.text('английский'), findsOneWidget);
      expect(find.textContaining('казахский'), findsNothing);
      expect(find.textContaining('Арахис'), findsNothing);
      expect(find.text(_limitedEmpty), findsNothing);
    },
  );

  testWidgets(
    'retains findings on review and expands each evidence source separately',
    (tester) async {
      final repository = _ControlledRepository();
      await _pumpDetails(tester, repository);
      repository.requests.single.complete(
        AllergenAnalysisModel.fromResponse(
          allergenResponse(
            status: 'needs_review',
            reasons: const [
              'source_equivalence_unverified',
              'unrecognized_clause_content',
              'future_reason',
            ],
            findings: [
              allergenFinding(quote: ' МОЛОКО🥛 '),
              allergenFinding(
                statement: 'precautionary',
                quote: 'milk',
                field: 'ingredientsTextRu',
              ),
              allergenFinding(
                category: 'egg',
                statement: 'ambiguous',
                field: 'ingredients',
              ),
            ],
          ),
        ),
      );
      await _reachAnalysis(tester);
      expect(find.text('Требуется дополнительная проверка.'), findsOneWidget);
      expect(find.text('Категории с упоминаниями (2)'), findsOneWidget);
      expect(
        tester.getTopLeft(find.text('Упоминание в составе')).dy,
        lessThan(
          tester.getTopLeft(find.text('Требуется дополнительная проверка.')).dy,
        ),
      );
      expect(
        find.text('Соответствие версий состава не подтверждено.'),
        findsNothing,
      );
      expect(find.text('Неоднозначное упоминание'), findsOneWidget);
      await _expand(tester, 'Упоминание в составе');
      expect(_quote(' МОЛОКО🥛 '), findsOneWidget);
      expect(find.text('Оригинальный состав'), findsWidgets);
      await _expand(tester, 'Возможное присутствие или следы');
      expect(_quote('milk'), findsOneWidget);
      expect(_quote('May contain'), findsOneWidget);
      expect(_quote('Құрамы • контекст'), findsNWidgets(2));
      expect(find.text('Формулировка предупреждения'), findsOneWidget);
      expect(find.text('Русский текст из источника'), findsWidgets);
      expect(find.text(_limitedEmpty), findsNothing);
      await _expand(tester, 'Подробнее об анализе');
      expect(
        find.text('Соответствие версий состава не подтверждено.'),
        findsOneWidget,
      );
      expect(
        find.text('Часть формулировок не удалось распознать.'),
        findsOneWidget,
      );
      expect(
        find.text('Проверьте дополнительные сведения на упаковке.'),
        findsOneWidget,
      );
      expect(find.textContaining('лишь частично'), findsOneWidget);
      expect(
        find.textContaining('Перед употреблением проверьте'),
        findsOneWidget,
      );
    },
  );

  for (final (status, label) in [
    ('needs_review', 'Требуется дополнительная проверка.'),
    ('insufficient_data', 'Недостаточно сведений о составе для анализа.'),
  ]) {
    testWidgets('keeps empty $status distinct from completed', (tester) async {
      final repository = _ControlledRepository();
      await _pumpDetails(tester, repository);
      repository.requests.single.complete(
        AllergenAnalysisModel.fromResponse(allergenResponse(status: status)),
      );
      await _reachAnalysis(tester);
      expect(find.text(label), findsOneWidget);
      expect(find.text(_limitedEmpty), findsNothing);
      expect(
        find.descendant(
          of: find.byType(AllergenAnalysisSection),
          matching: find.byType(ExpansionTile),
        ),
        findsOneWidget,
      );
      expect(find.text('Категории с упоминаниями (0)'), findsNothing);
    });
  }

  testWidgets(
    'offline keeps product details usable and manual retry can succeed',
    (tester) async {
      final repository = _ControlledRepository();
      await _pumpDetails(tester, repository);
      repository.requests.single.completeError(
        const NetworkException('offline'),
      );
      await _reachAnalysis(tester);
      expect(find.text('Анализ недоступен'), findsOneWidget);
      expect(
        find.textContaining('Проверьте подключение к сети'),
        findsOneWidget,
      );
      await tester.scrollUntilVisible(
        find.byType(ProductHeroCard),
        -400,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Coca-Cola Original Taste'), findsOneWidget);
      await _reachAnalysis(tester);
      expect(find.text(_limitedEmpty), findsNothing);
      await tester.ensureVisible(find.text('Повторить анализ'));
      await tester.tap(find.text('Повторить анализ'));
      await tester.pump();
      expect(repository.calls, [allergenProductId, allergenProductId]);
      expect(find.text('Анализируем состав…'), findsOneWidget);
      repository.requests.last.complete(
        emptyAllergenAnalysis(allergenProductId),
      );
      await tester.pumpAndSettle();
      expect(find.text(_limitedEmpty), findsOneWidget);
    },
  );

  testWidgets('retryable HTTP and timeout failures offer one manual retry', (
    tester,
  ) async {
    final repository = _ControlledRepository();
    await _pumpDetails(tester, repository);
    repository.requests.single.completeError(
      const ServerException(
        'private server message',
        operationalError: ApiOperationalError(
          code: 'ANALYSIS_FAILED',
          message: 'private',
          retryable: true,
        ),
      ),
    );
    await _reachAnalysis(tester);
    expect(find.textContaining('private'), findsNothing);
    await tester.ensureVisible(find.text('Повторить анализ'));
    await tester.tap(find.text('Повторить анализ'));
    await tester.pump();
    repository.requests.last.completeError(
      const RequestTimeoutException('timeout'),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('не успел ответить'), findsOneWidget);
    expect(find.text('Повторить анализ'), findsOneWidget);
    expect(repository.requests.length, 2);
  });

  for (final (name, error) in <(String, AppException)>[
    (
      'rate limited',
      const ServerException('error', kind: ApiErrorKind.rateLimited),
    ),
    (
      'invalid input',
      const ServerException('error', kind: ApiErrorKind.validation),
    ),
    ('missing product', const NotFoundException('error')),
    (
      'permanent operational error',
      const ServerException(
        'error',
        operationalError: ApiOperationalError(
          code: 'ANALYSIS_FAILED',
          message: 'bad input',
          retryable: false,
        ),
      ),
    ),
    ('malformed response', const InvalidResponseException('error')),
  ]) {
    testWidgets('$name never renders a successful empty state or retry', (
      tester,
    ) async {
      final repository = _ControlledRepository();
      await _pumpDetails(tester, repository);
      repository.requests.single.completeError(error);
      await _reachAnalysis(tester);
      await tester.pumpAndSettle();
      expect(find.text('Повторить анализ'), findsNothing);
      expect(find.text(_limitedEmpty), findsNothing);
      expect(repository.requests, hasLength(1));
    });
  }

  testWidgets('discards a late response after rapid A → B → A selection', (
    tester,
  ) async {
    final repository = _ControlledRepository();
    await _pumpDetails(tester, repository);
    await _pumpDetails(tester, repository, id: secondAllergenProductId);
    await _pumpDetails(tester, repository);
    expect(repository.calls, [
      allergenProductId,
      secondAllergenProductId,
      allergenProductId,
    ]);
    repository.requests.last.complete(emptyAllergenAnalysis(allergenProductId));
    repository.requests[1].complete(
      emptyAllergenAnalysis(secondAllergenProductId),
    );
    repository.requests.first.complete(
      AllergenAnalysisModel.fromResponse(
        allergenResponse(findings: [allergenFinding()]),
      ),
    );
    await _reachAnalysis(tester);
    await tester.pumpAndSettle();
    expect(find.text(_limitedEmpty), findsOneWidget);
    expect(find.text('Упоминание в составе'), findsNothing);
  });

  testWidgets(
    'ignores pending completion after the details screen is removed',
    (tester) async {
      final repository = _ControlledRepository();
      await _pumpDetails(tester, repository);
      await tester.pumpWidget(const MaterialApp(home: SizedBox()));
      repository.requests.single.completeError(const NetworkException('late'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byType(AllergenAnalysisSection), findsNothing);
    },
  );

  testWidgets('a same-ID cached refresh does not reload analysis', (
    tester,
  ) async {
    final repository = _ControlledRepository();
    await _pumpDetails(
      tester,
      repository,
      productService: ProductService(
        FakeProductRepository(
          createTestProduct(id: allergenProductId, name: 'Fresh product'),
        ),
      ),
    );
    repository.requests.single.complete(
      emptyAllergenAnalysis(allergenProductId),
    );
    await tester.pumpAndSettle();
    expect(find.text('Fresh product'), findsOneWidget);
    expect(repository.calls, [allergenProductId]);
  });

  testWidgets(
    'a cached barcode refresh to a new ID discards the old analysis',
    (tester) async {
      final repository = _ControlledRepository();
      await _pumpDetails(
        tester,
        repository,
        productService: ProductService(
          FakeProductRepository(createTestProduct(id: secondAllergenProductId)),
        ),
      );
      await tester.pump();
      expect(repository.calls, [allergenProductId, secondAllergenProductId]);
      repository.requests.last.complete(
        emptyAllergenAnalysis(secondAllergenProductId),
      );
      repository.requests.first.complete(
        AllergenAnalysisModel.fromResponse(
          allergenResponse(findings: [allergenFinding()]),
        ),
      );
      await _reachAnalysis(tester);
      expect(find.text(_limitedEmpty), findsOneWidget);
      expect(find.text('Упоминание в составе'), findsNothing);
    },
  );

  testWidgets('switches to Kazakh without translating evidence or refetching', (
    tester,
  ) async {
    final locale = TazaLocaleController();
    addTearDown(locale.dispose);
    final repository = _ControlledRepository();
    await _pumpDetails(tester, repository, locale: locale);
    repository.requests.single.complete(
      AllergenAnalysisModel.fromResponse(
        allergenResponse(
          findings: [
            allergenFinding(category: 'gluten_cereals', quote: 'wheat flour'),
          ],
        ),
      ),
    );
    await _reachAnalysis(tester);
    await _expand(tester, 'Упоминание в составе');
    expect(_quote('wheat flour'), findsOneWidget);

    final change = locale.setLocale(TazaLocale.kk);
    await tester.pumpAndSettle();
    await change;
    expect(find.text('Аллергендер'), findsOneWidget);
    expect(find.text('Құрамда аталған'), findsOneWidget);
    expect(find.text('Аталған санаттар (1)'), findsOneWidget);
    expect(find.text('Талдау туралы толығырақ'), findsOneWidget);
    expect(find.text('Құрамында глютен бар дәнді дақылдар'), findsOneWidget);
    expect(_quote('wheat flour'), findsOneWidget);
    expect(repository.calls, [allergenProductId]);
  });

  testWidgets('uses a neutral separate row for an unknown finding category', (
    tester,
  ) async {
    final repository = _ControlledRepository();
    await _pumpDetails(tester, repository);
    final response = allergenResponse(
      findings: [allergenFinding(category: 'future_category')],
    );
    final data = response['data'] as Map<String, dynamic>;
    (data['coverage'] as Map<String, dynamic>)['categoryIds'] = [
      'future_category',
    ];
    repository.requests.single.complete(
      AllergenAnalysisModel.fromResponse(response),
    );
    await _reachAnalysis(tester);
    expect(find.text('Категория без перевода'), findsOneWidget);
    expect(find.byIcon(Icons.label_outline), findsOneWidget);
    expect(find.text('future_category'), findsNothing);
    await _expand(tester, 'Упоминание в составе');
    expect(_quote('МОЛОКО'), findsOneWidget);
  });

  testWidgets(
    'places analysis below the score and above Halal Check and nutrition',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(800, 1600));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final repository = _ControlledRepository();
      await _pumpDetails(tester, repository);
      repository.requests.single.complete(
        emptyAllergenAnalysis(allergenProductId),
      );
      await tester.pumpAndSettle();
      double top(Type type) => tester.getTopLeft(find.byType(type)).dy;
      expect(top(ProductHeroCard), lessThan(top(ProductScoreSummaryCard)));
      expect(
        top(ProductScoreSummaryCard),
        lessThan(top(AllergenAnalysisSection)),
      );
      expect(top(AllergenAnalysisSection), lessThan(top(HalalCheckCard)));
      expect(top(HalalCheckCard), lessThan(top(ProductNutritionSection)));
    },
  );

  testWidgets(
    'wraps long evidence and labels in a narrow dark layout with larger text',
    (tester) async {
      const viewport = Size(320, 640);
      await tester.binding.setSurfaceSize(viewport);
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final locale = TazaLocaleController(initialLocale: TazaLocale.kk);
      addTearDown(locale.dispose);
      final quote = List.filled(15, 'Құрам • mixed language 🥛').join(' ');
      final analysis = AllergenAnalysisModel.fromResponse(
        allergenResponse(
          findings: [allergenFinding(category: 'gluten_cereals', quote: quote)],
        ),
      );
      await tester.pumpWidget(
        TazaLocalizationScope(
          controller: locale,
          child: MaterialApp(
            theme: ThemeData.dark(),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: const TextScaler.linear(1.35)),
              child: child!,
            ),
            home: Scaffold(
              body: SingleChildScrollView(
                child: AllergenAnalysisSection(
                  analysis: analysis,
                  error: null,
                  onRetry: () {},
                ),
              ),
            ),
          ),
        ),
      );
      await _expand(tester, 'Құрамда аталған');
      expect(_quote(quote), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}

class _ControlledRepository implements AllergenAnalysisRepository {
  final calls = <String>[];
  final requests = <Completer<AllergenAnalysis>>[];

  @override
  Future<AllergenAnalysis> findByProductId(String productId) {
    calls.add(productId);
    final request = Completer<AllergenAnalysis>();
    requests.add(request);
    return request.future;
  }
}

Future<void> _pumpDetails(
  WidgetTester tester,
  _ControlledRepository repository, {
  String id = allergenProductId,
  TazaLocaleController? locale,
  ProductService? productService,
}) async {
  final app = MaterialApp(
    home: ProductDetailsScreen(
      product: createTestProduct(id: id),
      refreshFromNetwork: productService != null,
      productService: productService,
      enableTazaScorePreview: false,
      allergenAnalysisRepository: repository,
    ),
  );
  await tester.pumpWidget(
    locale == null
        ? app
        : TazaLocalizationScope(controller: locale, child: app),
  );
}

Future<void> _reachAnalysis(WidgetTester tester) async {
  await tester.scrollUntilVisible(
    find.byType(AllergenAnalysisSection),
    280,
    scrollable: find.byType(Scrollable).first,
  );
  await tester.pump();
}

Future<void> _expand(WidgetTester tester, String label) async {
  final tile = find.text(label);
  await Scrollable.ensureVisible(tester.element(tile), alignment: 0.4);
  await tester.pumpAndSettle();
  await tester.tap(tile);
  await tester.pumpAndSettle();
}

Finder _quote(String original) => find.byWidgetPredicate(
  (widget) => widget is SelectableText && widget.data == original,
);
