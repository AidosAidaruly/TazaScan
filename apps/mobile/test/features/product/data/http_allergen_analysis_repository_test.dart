import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:project/src/core/errors/app_exception.dart';
import 'package:project/src/core/network/api_client.dart';
import 'package:project/src/features/product/data/models/allergen_analysis_model.dart';
import 'package:project/src/features/product/data/repositories/http_allergen_analysis_repository.dart';
import 'package:project/src/features/product/domain/entities/allergen_analysis.dart';

import '../allergen_analysis_fixture.dart';

void main() {
  group('analysis response', () {
    test('reads a completed response with original UTF-16 evidence', () {
      const quote = ' МОЛОКО🥛 ';
      final analysis = AllergenAnalysisModel.fromResponse(
        allergenResponse(
          findings: [allergenFinding(quote: quote, field: 'ingredients')],
        ),
      );
      final finding = analysis.findings.single;
      final evidence = finding.evidence.first;
      expect(analysis.productId, allergenProductId);
      expect(analysis.inputRevision, 'sha-256-input-revision');
      expect(analysis.mode, AllergenAnalysisMode.rules);
      expect(analysis.methodologyVersion, 'rules-v2');
      expect(analysis.status, AllergenAnalysisStatus.completed);
      expect(finding.categoryId.value, 'milk');
      expect(finding.method, AllergenDetectionMethod.rule);
      expect(finding.statement, AllergenStatement.direct);
      expect(finding.methodologyVersion, 'rules-v2');
      expect(evidence.quote, quote);
      expect(evidence.field, AllergenSourceField.ingredientArray);
      expect(evidence.role, AllergenEvidenceRole.mention);
      expect(evidence.index, 2);
      expect(evidence.start, 14);
      expect(evidence.end - evidence.start, quote.length);
      expect(finding.evidence.last.role, AllergenEvidenceRole.context);
    });

    test(
      'reads empty completed results and runtime input and language coverage',
      () {
        final result = emptyAllergenAnalysis(allergenProductId);
        expect(result.findings, isEmpty);
        expect(result.reasons, isEmpty);
        expect(result.coverage.categoryIds.map((id) => id.value), [
          'milk',
          'soy',
          'egg',
          'gluten_cereals',
          'peanut',
        ]);
        expect(
          result.coverage.input,
          AllergenInputCoverage.recognizedVocabulary,
        );
        expect(result.coverage.sourceField, AllergenSourceField.original);
        expect(result.coverage.languageHints, ['ru', 'unknown']);
        expect(result.coverage.observedScripts, [
          AllergenObservedScript.latin,
          AllergenObservedScript.cyrillic,
        ]);
        expect(
          result.coverage.languageCapabilities.map((item) => item.language),
          ['en', 'ru', 'kk'],
        );
        expect(
          result.coverage.languageCapabilities.map((item) => item.support),
          everyElement(AllergenLanguageSupport.limited),
        );
      },
    );

    test(
      'reads review, unknown reasons, and separate precautionary evidence',
      () {
        final result = AllergenAnalysisModel.fromResponse(
          allergenResponse(
            status: 'needs_review',
            reasons: ['new_review_reason'],
            findings: [
              allergenFinding(),
              allergenFinding(
                statement: 'precautionary',
                field: 'ingredientsTextRu',
              ),
              allergenFinding(statement: 'ambiguous'),
            ],
          ),
        );
        expect(result.status, AllergenAnalysisStatus.needsReview);
        expect(result.reasons.single.value, 'new_review_reason');
        expect(
          result.findings.map((item) => item.statement),
          AllergenStatement.values,
        );
        final qualifier = result.findings[1].evidence[1];
        expect(qualifier.role, AllergenEvidenceRole.qualifier);
        expect(qualifier.quote, 'May contain');
        expect(qualifier.field, AllergenSourceField.russianSource);
        expect(qualifier.index, isNull);
      },
    );

    test('reads insufficient data as an analysis outcome', () {
      final result = AllergenAnalysisModel.fromResponse(
        allergenResponse(status: 'insufficient_data'),
      );
      expect(result.status, AllergenAnalysisStatus.insufficientData);
      expect(result.coverage.sourceField, isNull);
      expect(result.coverage.input, AllergenInputCoverage.unavailable);
      expect(result.reasons.single.value, 'missing_ingredients');
      expect(result.findings, isEmpty);
    });

    test('preserves future category IDs and hybrid detection method', () {
      final finding = allergenFinding(category: 'future_category')
        ..['method'] = 'both';
      final payload = allergenResponse(findings: [finding]);
      final data = payload['data'] as Map<String, dynamic>;
      data['mode'] = 'hybrid';
      (data['coverage'] as Map<String, dynamic>)['categoryIds'] = [
        'future_category',
      ];
      final result = AllergenAnalysisModel.fromResponse(payload);
      expect(result.mode, AllergenAnalysisMode.hybrid);
      expect(result.findings.single.method, AllergenDetectionMethod.both);
      expect(result.findings.single.categoryId.value, 'future_category');
    });

    for (final key in [
      'productId',
      'inputRevision',
      'mode',
      'methodologyVersion',
      'status',
      'reasons',
      'findings',
      'coverage',
    ]) {
      test('rejects absent $key', () {
        final response = allergenResponse();
        (response['data'] as Map<String, dynamic>).remove(key);
        expect(
          () => AllergenAnalysisModel.fromResponse(response),
          throwsFormatException,
        );
      });
    }

    test('rejects incompatible status and coverage', () {
      final response = allergenResponse();
      final data = response['data'] as Map<String, dynamic>;
      (data['coverage'] as Map<String, dynamic>)['input'] =
          'partial_or_uncertain';
      expect(
        () => AllergenAnalysisModel.fromResponse(response),
        throwsFormatException,
      );
    });

    test('rejects a finding outside runtime category coverage', () {
      final response = allergenResponse(
        findings: [allergenFinding(category: 'future_category')],
      );
      expect(
        () => AllergenAnalysisModel.fromResponse(response),
        throwsFormatException,
      );
    });

    test('rejects offsets that do not measure the quote in UTF-16', () {
      final finding = allergenFinding(quote: '🥛');
      (finding['evidence'] as List<Map<String, dynamic>>).first['end'] = 15;
      expect(
        () => AllergenAnalysisModel.fromResponse(
          allergenResponse(findings: [finding]),
        ),
        throwsFormatException,
      );
    });

    test('rejects a precautionary finding without a qualifier', () {
      final finding = allergenFinding(statement: 'precautionary');
      (finding['evidence'] as List<Map<String, dynamic>>).removeAt(1);
      expect(
        () => AllergenAnalysisModel.fromResponse(
          allergenResponse(findings: [finding]),
        ),
        throwsFormatException,
      );
    });

    test('rejects missing array index and negative locations', () {
      final finding = allergenFinding(field: 'ingredients');
      final evidence =
          (finding['evidence'] as List<Map<String, dynamic>>).first;
      for (final invalid in [null, -1]) {
        evidence['index'] = invalid;
        expect(
          () => AllergenAnalysisModel.fromResponse(
            allergenResponse(findings: [finding]),
          ),
          throwsFormatException,
        );
      }
    });
  });

  group('HTTP analysis repository', () {
    test(
      'requests the exact UUID on the configured host without a query',
      () async {
        final repository = _repository((request) async {
          expect(request.method, 'GET');
          expect(
            request.url.toString(),
            'https://api.example.test/products/$allergenProductId/allergen-analysis',
          );
          expect(request.headers['accept'], 'application/json');
          return _response(200, allergenResponse());
        });
        expect(
          (await repository.findByProductId(allergenProductId)).productId,
          allergenProductId,
        );
      },
    );

    test('rejects a response for another product', () async {
      final repository = _repository(
        (_) async => _response(
          200,
          allergenResponse(productId: secondAllergenProductId),
        ),
      );
      await expectLater(
        repository.findByProductId(allergenProductId),
        throwsA(isA<InvalidResponseException>()),
      );
    });

    test(
      'preserves retry instructions and details on operational errors',
      () async {
        for (final retryable in [true, false]) {
          final repository = _repository(
            (_) async => _response(500, {
              'error': {
                'code': 'ANALYSIS_FAILED',
                'message': 'Internal error',
                'retryable': retryable,
              },
            }),
          );
          await expectLater(
            repository.findByProductId(allergenProductId),
            throwsA(
              isA<ServerException>()
                  .having((error) => error.statusCode, 'status', 500)
                  .having(
                    (error) => error.operationalError?.code,
                    'code',
                    'ANALYSIS_FAILED',
                  )
                  .having(
                    (error) => error.operationalError?.message,
                    'message',
                    'Internal error',
                  )
                  .having(
                    (error) => error.operationalError?.retryable,
                    'retryable',
                    retryable,
                  ),
            ),
          );
        }
      },
    );

    test('preserves a 404 as an operational failure', () async {
      final repository = _repository(
        (_) async => _response(404, {
          'error': {
            'code': 'PRODUCT_NOT_FOUND',
            'message': 'Missing product',
            'retryable': false,
          },
        }),
      );
      await expectLater(
        repository.findByProductId(allergenProductId),
        throwsA(
          isA<NotFoundException>().having(
            (error) => error.operationalError?.code,
            'code',
            'PRODUCT_NOT_FOUND',
          ),
        ),
      );
    });

    for (final (code, kind) in [
      (400, ApiErrorKind.validation),
      (429, ApiErrorKind.rateLimited),
    ]) {
      test('maps HTTP $code even when the body is a proxy page', () async {
        final repository = _repository(
          (_) async => http.Response('<html>', code),
        );
        await expectLater(
          repository.findByProductId(allergenProductId),
          throwsA(
            isA<ServerException>().having((error) => error.kind, 'kind', kind),
          ),
        );
      });
    }

    test('handles a timeout without retrying', () async {
      var calls = 0;
      final repository = _repository((_) {
        calls++;
        return Completer<http.Response>().future;
      });
      await expectLater(
        repository.findByProductId(allergenProductId),
        throwsA(isA<RequestTimeoutException>()),
      );
      expect(calls, 1);
    });

    test('handles unreachable service', () async {
      final repository = _repository(
        (_) async => throw http.ClientException('offline'),
      );
      await expectLater(
        repository.findByProductId(allergenProductId),
        throwsA(isA<NetworkException>()),
      );
    });

    test('rejects invalid JSON, incomplete JSON, and invalid UTF-8', () async {
      for (final response in [
        http.Response('invalid', 200),
        _response(200, {'data': {}}),
        http.Response.bytes([0xff, 0xfe], 200),
      ]) {
        final repository = _repository((_) async => response);
        await expectLater(
          repository.findByProductId(allergenProductId),
          throwsA(isA<InvalidResponseException>()),
        );
      }
    });
  });
}

HttpAllergenAnalysisRepository _repository(MockClientHandler handler) {
  final client = ApiClient(
    httpClient: MockClient(handler),
    baseUrl: 'https://api.example.test',
    timeout: const Duration(milliseconds: 50),
  );
  addTearDown(client.close);
  return HttpAllergenAnalysisRepository(client);
}

http.Response _response(int status, Map<String, dynamic> json) =>
    http.Response.bytes(utf8.encode(jsonEncode(json)), status);
