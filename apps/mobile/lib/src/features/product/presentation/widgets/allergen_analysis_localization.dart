import 'package:project/src/core/errors/app_exception.dart';
import 'package:project/src/core/localization/taza_localizations.dart';
import 'package:project/src/features/product/domain/entities/allergen_analysis.dart';

extension AllergenAnalysisStrings on TazaStrings {
  String get allergenLoading =>
      pick(ru: 'Анализируем состав…', kk: 'Құрам талданып жатыр…');

  String get allergenPackagingReminder => pick(
    ru: 'Перед употреблением проверьте состав и предупреждения на упаковке.',
    kk: 'Тұтынар алдында қаптамадағы құрам мен ескертулерді тексеріңіз.',
  );

  String get allergenCategoryCoverage =>
      pick(ru: 'Категории в пределах анализа', kk: 'Талдау қамтитын санаттар');

  String get allergenLanguageCoverage => pick(
    ru: 'Ограниченный словарь по языкам',
    kk: 'Тілдер бойынша шектеулі сөздік',
  );

  String get allergenEvidence =>
      pick(ru: 'Исходный текст', kk: 'Бастапқы мәтін');

  String get allergenDetails =>
      pick(ru: 'Подробнее об анализе', kk: 'Талдау туралы толығырақ');

  String get allergenReviewHeading => pick(
    ru: 'Требуется дополнительная проверка.',
    kk: 'Қосымша тексеру қажет.',
  );

  String get allergenReviewNote => pick(
    ru: 'В сведениях о составе остались неясности.',
    kk: 'Құрам туралы мәлімет толық анық емес.',
  );

  String get allergenInsufficientData => pick(
    ru: 'Недостаточно сведений о составе для анализа.',
    kk: 'Талдау үшін құрам туралы ақпарат жеткіліксіз.',
  );

  String get allergenEmptyResult => pick(
    ru: 'В пределах поддерживаемого анализа упоминания аллергенов не обнаружены.',
    kk: 'Талдау қамтитын санаттар бойынша аллергендердің аталғаны анықталмады.',
  );

  String get allergenEmptyCaution => pick(
    ru: 'Аллергены всё равно могут присутствовать.',
    kk: 'Өнімде аллергендер болуы мүмкін.',
  );

  String get allergenMentionsFound => pick(
    ru: 'Найдены упоминания аллергенов',
    kk: 'Аллергендер туралы мәлімет табылды',
  );

  String allergenMentionedCategories(int count) => pick(
    ru: 'Категории с упоминаниями ($count)',
    kk: 'Аталған санаттар ($count)',
  );

  String allergenCoverageSummary(int count) => pick(
    ru: 'Категории в охвате анализа ($count)',
    kk: 'Талдау қамтитын санаттар ($count)',
  );

  String get allergenRulesDescription => pick(
    ru: 'Анализ ищет знакомые слова в составе и предупреждениях по словарю и правилам.',
    kk: 'Талдау құрам мен ескертулердегі сөздерді сөздік пен ережелер арқылы іздейді.',
  );

  String get allergenUnavailable =>
      pick(ru: 'Анализ недоступен', kk: 'Талдау қолжетімсіз');

  String allergenFailure(AppException error) => switch (error) {
    NetworkException() => pick(
      ru: 'Проверьте подключение к сети.',
      kk: 'Желі байланысын тексеріңіз.',
    ),
    RequestTimeoutException() => pick(
      ru: 'Сервер не успел ответить на запрос анализа.',
      kk: 'Сервер талдау сұрауына уақытында жауап бермеді.',
    ),
    NotFoundException() => pick(
      ru: 'Товар для анализа не найден.',
      kk: 'Талдауға арналған өнім табылмады.',
    ),
    ServerException(kind: ApiErrorKind.rateLimited) => pick(
      ru: 'Слишком много запросов. Анализ будет доступен позже.',
      kk: 'Сұрау тым көп. Талдау кейін қолжетімді болады.',
    ),
    _ => pick(
      ru: 'Не удалось завершить анализ состава.',
      kk: 'Құрамды талдау аяқталмады.',
    ),
  };

  String allergenCategory(AllergenCategoryId category) =>
      switch (category.value) {
        'milk' => pick(ru: 'Молоко', kk: 'Сүт'),
        'soy' => pick(ru: 'Соя', kk: 'Соя'),
        'egg' => pick(ru: 'Яйца', kk: 'Жұмыртқа'),
        'gluten_cereals' => pick(
          ru: 'Злаки, содержащие глютен',
          kk: 'Құрамында глютен бар дәнді дақылдар',
        ),
        'peanut' => pick(ru: 'Арахис', kk: 'Жержаңғақ'),
        _ => pick(ru: 'Категория без перевода', kk: 'Аудармасы жоқ санат'),
      };

  String allergenLanguage(String language) => switch (language) {
    'en' => pick(ru: 'английский', kk: 'ағылшын'),
    'ru' => pick(ru: 'русский', kk: 'орыс'),
    'kk' => pick(ru: 'казахский', kk: 'қазақ'),
    _ => pick(ru: 'язык без перевода', kk: 'аудармасы жоқ тіл'),
  };

  String allergenStatement(AllergenStatement statement) => switch (statement) {
    AllergenStatement.direct => pick(
      ru: 'Упоминание в составе',
      kk: 'Құрамда аталған',
    ),
    AllergenStatement.precautionary => pick(
      ru: 'Возможное присутствие или следы',
      kk: 'Болуы немесе іздері кездесуі мүмкін',
    ),
    AllergenStatement.ambiguous => pick(
      ru: 'Неоднозначное упоминание',
      kk: 'Екіұшты тұжырым',
    ),
  };

  String allergenEvidenceRole(AllergenEvidenceRole role) => switch (role) {
    AllergenEvidenceRole.mention => pick(
      ru: 'Упоминание ингредиента',
      kk: 'Аталған ингредиент',
    ),
    AllergenEvidenceRole.qualifier => pick(
      ru: 'Формулировка предупреждения',
      kk: 'Ескертудің тұжырымы',
    ),
    AllergenEvidenceRole.context => pick(ru: 'Контекст', kk: 'Мәнмәтін'),
  };

  String allergenEvidenceSource(AllergenSourceField field) => switch (field) {
    AllergenSourceField.original => pick(
      ru: 'Оригинальный состав',
      kk: 'Бастапқы құрам мәтіні',
    ),
    AllergenSourceField.russianSource => pick(
      ru: 'Русский текст из источника',
      kk: 'Дереккөздегі орысша мәтін',
    ),
    AllergenSourceField.ingredientArray => pick(
      ru: 'Список ингредиентов',
      kk: 'Ингредиенттер тізімі',
    ),
  };

  String? allergenInputNote(AllergenInputCoverage input) => switch (input) {
    AllergenInputCoverage.partialOrUncertain => pick(
      ru: 'Этот состав удалось проанализировать лишь частично или с оговорками.',
      kk: 'Бұл құрам ішінара талданды немесе қосымша тексеруді қажет етеді.',
    ),
    AllergenInputCoverage.unrecognized => pick(
      ru: 'В этом составе не распознаны слова из словаря анализа.',
      kk: 'Бұл құрамнан талдау сөздігіндегі сөздер танылмады.',
    ),
    _ => null,
  };

  String allergenReason(AllergenReasonCode reason) => switch (reason.value) {
    'source_conflict' => pick(
      ru: 'Версии состава расходятся.',
      kk: 'Құрам нұсқалары бір-біріне сәйкес келмейді.',
    ),
    'source_equivalence_unverified' => pick(
      ru: 'Соответствие версий состава не подтверждено.',
      kk: 'Құрам нұсқаларының сәйкестігі расталмаған.',
    ),
    'alternative_ingredient' => pick(
      ru: 'Указаны альтернативные ингредиенты.',
      kk: 'Баламалы ингредиенттер көрсетілген.',
    ),
    'ambiguous_ingredient' => pick(
      ru: 'Формулировку об ингредиенте можно понять по-разному.',
      kk: 'Ингредиент туралы тұжырым екіұшты.',
    ),
    'precautionary_scope_unclear' => pick(
      ru: 'Неясно, к каким ингредиентам относится предупреждение.',
      kk: 'Ескертудің қай ингредиенттерге қатысты екені белгісіз.',
    ),
    'partial_ingredient_information' => pick(
      ru: 'Есть только часть сведений о составе.',
      kk: 'Құрам туралы мәліметтің бір бөлігі ғана бар.',
    ),
    'unsupported_clause_language' => pick(
      ru: 'Язык части состава не поддерживается.',
      kk: 'Құрамның бір бөлігінің тілі қолдау аясынан тыс.',
    ),
    'unrecognized_clause_content' => pick(
      ru: 'Часть формулировок не удалось распознать.',
      kk: 'Кей тұжырымдар танылмады.',
    ),
    'evidence_unmappable' => pick(
      ru: 'Часть формулировок не удалось сопоставить с исходным текстом.',
      kk: 'Кей тұжырымдар бастапқы мәтінмен сәйкестендірілмеді.',
    ),
    'threshold_unknown' => pick(
      ru: 'В составе недостаточно сведений о количестве ингредиента.',
      kk: 'Құрамда ингредиент мөлшері туралы мәлімет жеткіліксіз.',
    ),
    'missing_ingredients' => pick(
      ru: 'В карточке нет состава.',
      kk: 'Өнім карточкасында құрам көрсетілмеген.',
    ),
    'placeholder_only' || 'unusable_ingredient_information' => pick(
      ru: 'Доступный текст не содержит пригодного для анализа состава.',
      kk: 'Қолжетімді мәтінде талдауға жарамды құрам көрсетілмеген.',
    ),
    'generated_translation_only' => pick(
      ru: 'Доступен только автоматический перевод состава.',
      kk: 'Құрамның автоматты аудармасы ғана бар.',
    ),
    _ => pick(
      ru: 'Проверьте дополнительные сведения на упаковке.',
      kk: 'Қаптамадағы қосымша мәліметті тексеріңіз.',
    ),
  };
}
