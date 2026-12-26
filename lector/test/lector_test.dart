import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:nfc_ezto/main.dart';
import 'package:nfc_ezto/services/api.dart';
import 'package:nfc_ezto/services/nfc_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Un teléfono con NFC al que se le acerca una tarjeta cuando la prueba lo dice.
class NfcFalso extends NfcService {
  EstadoNfc tiene = EstadoNfc.lista;
  String? tarjeta;

  @override
  Future<EstadoNfc> estado() async => tiene;

  @override
  Future<String?> leer() async {
    await Future<void>.delayed(const Duration(milliseconds: 500));
    final leida = tarjeta;
    tarjeta = null;
    return leida;
  }

  @override
  Future<void> cancelar() async {}
}

typedef Atender = http.Response Function(http.Request pedido, Map<String, dynamic> cuerpo);

http.Response json(Object? datos, [int estado = 200]) =>
    http.Response.bytes(utf8.encode(jsonEncode(datos)), estado, headers: {'content-type': 'application/json'});

late NfcFalso nfc;
final pedidos = <String>[];

Future<void> abrir(WidgetTester t, Atender atender, {int nivel = 2, bool dentro = true}) async {
  pedidos.clear();
  SharedPreferences.setMockInitialValues(dentro
      ? {
          'servidor': 'http://gym:8080',
          'refresh': 'r1',
          'usuario': jsonEncode({'level': nivel, 'role': 'gym_employee', 'gym_name': 'Gimnasio Altura'}),
        }
      : {});
  NfcService.yo = nfc = NfcFalso();
  Api.yo = Api(
    cliente: MockClient((p) async {
      final ruta = p.url.path.replaceFirst('/api', '');
      pedidos.add(ruta);
      if (ruta == '/auth/refresh') return json({'token': 't2', 'user': {'level': nivel, 'gym_name': 'Gimnasio Altura'}});
      if (dentro && p.headers['authorization'] != 'Bearer t2') return json({'code': 'not_signed_in', 'detail': 'x'}, 401);
      return atender(p, p.body.isEmpty ? {} : jsonDecode(p.body) as Map<String, dynamic>);
    }),
  );
  await Api.yo.cargar();
  await t.pumpWidget(const MyApp());
  await t.pump();
}

Future<void> tocar(WidgetTester t, String texto) async {
  await t.tap(find.text(texto).last);
  await esperar(t);
}

/// Los indicadores de espera giran sin fin, así que no sirve `pumpAndSettle`.
Future<void> esperar(WidgetTester t) async {
  for (var i = 0; i < 12; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

Future<void> cerrar(WidgetTester t) async {
  await t.pumpWidget(const SizedBox());
  await t.pump(const Duration(seconds: 8));
}

void main() {
  test('la dirección se puede escribir de varias formas', () {
    expect(Api.limpiarDireccion(' 192.168.1.50:8080 '), 'http://192.168.1.50:8080');
    expect(Api.limpiarDireccion('https://gym.example/login/'), 'https://gym.example');
    expect(() => Api.limpiarDireccion(''), throwsA(isA<ErrorApi>()));
    expect(bs(1234567.5), 'Bs 1.234.567,50');
  });

  testWidgets('un miembro no puede usar el lector y recepción sí', (t) async {
    await abrir(t, dentro: false, (p, c) {
      final miembro = c['email'] == 'miembro@example.com';
      return json({'token': 't', 'refresh': 'r', 'user': {'role': miembro ? 'gym_member' : 'gym_employee', 'level': 2, 'gym_name': 'Altura'}});
    });
    final campos = find.byType(TextField);
    await t.enterText(campos.at(0), 'gym:8080');
    await t.enterText(campos.at(1), 'miembro@example.com');
    await t.enterText(campos.at(2), 'clave');
    await tocar(t, 'Entrar');
    expect(find.textContaining('cuenta del personal'), findsOneWidget);
    await t.enterText(campos.at(1), 'recepcion@example.com');
    await tocar(t, 'Entrar');
    expect(find.text('Escanear para acceso'), findsOneWidget);
    // Al volver a abrir la app sigue adentro.
    final otra = Api();
    await otra.cargar();
    expect(otra.dentro, isTrue);
    expect(otra.servidor, 'http://gym:8080');
    await cerrar(t);
  });

  testWidgets('la puerta: renueva la sesión, deja pasar, niega y queda lista otra vez', (t) async {
    await abrir(t, (p, c) => switch (c['nfc_id']) {
          '04A1' => json({'access_granted': true, 'name': 'Camila', 'kind': 'entry', 'plan': 'Mensual', 'end_date': '2027-01-31'}),
          _ => json({'access_granted': false, 'name': '', 'reason': 'unknown_card'}),
        });
    await tocar(t, 'Escanear para acceso');
    expect(find.text('Acerca tu tarjeta para entrar o salir'), findsOneWidget);
    nfc.tarjeta = '04A1';
    await esperar(t);
    expect(find.text('Adelante, Camila'), findsOneWidget);
    expect(find.text('Mensual, hasta el 31/01/2027'), findsOneWidget);
    expect(pedidos, ['/nfc/access', '/auth/refresh', '/nfc/access']);
    nfc.tarjeta = 'FFFF';
    await esperar(t);
    expect(find.text('Tarjeta desconocida'), findsOneWidget);
    await t.pump(const Duration(seconds: 7));
    expect(find.text('Acerca tu tarjeta para entrar o salir'), findsOneWidget);
    await cerrar(t);
  });

  testWidgets('sin NFC se escribe el número para vincular', (t) async {
    Map<String, dynamic>? enviado;
    await abrir(t, (p, c) {
      enviado = c;
      return json({'name': 'Camila', 'nfc_id': c['nfc_id']});
    });
    nfc.tiene = EstadoNfc.noTiene;
    await tocar(t, 'Vincular nueva tarjeta');
    await t.enterText(find.byType(TextField), 'ab23cd');
    await tocar(t, 'Vincular tarjeta');
    expect(find.textContaining('no tiene NFC'), findsOneWidget);
    await t.enterText(find.byType(TextField).last, '04a1');
    await tocar(t, 'Usar este número');
    expect(enviado, {'pairing_code': 'AB23CD', 'nfc_id': '04a1'});
    expect(find.text('Ahora es la tarjeta de Camila.'), findsOneWidget);
    await cerrar(t);
  });

  testWidgets('la membresía se cobra después de ver el precio con promoción', (t) async {
    await abrir(t, (p, c) => switch (p.url.path) {
          '/api/plans' => json([
              {'id': 'p1', 'name': 'Mensual', 'description': 'Todo', 'price': 250, 'duration_months': 1, 'services_offered': ['Pesas'], 'active': true},
              {'id': 'p2', 'name': 'Antiguo', 'description': '', 'price': 1, 'duration_months': 1, 'services_offered': [], 'active': false},
            ]),
          '/api/memberships/quote' => json({'plan': 'Mensual', 'price': 200, 'months': 1, 'promotion': 'Primer mes'}),
          _ => json({'name': 'Camila', 'balance': 124}),
        });
    await tocar(t, 'Pagar membresía');
    expect(find.text('Antiguo'), findsNothing);
    await tocar(t, 'Pagar');
    nfc.tarjeta = '04A1';
    await esperar(t);
    expect(find.text('¿Cobrar Bs 200,00?'), findsOneWidget);
    expect(pedidos.last, '/memberships/quote');
    await tocar(t, 'Cobrar');
    expect(find.textContaining('Le quedan Bs 124,00'), findsOneWidget);
    await cerrar(t);
  });

  testWidgets('en la tienda, sin respuesta avisa que no se sabe si se cobró', (t) async {
    await abrir(t, (p, c) {
      if (p.method == 'GET') {
        return json([
          {'id': 'a', 'name': 'Agua', 'sale_price': 6.1, 'current_stock': 3, 'status': 'activo', 'image': null},
        ]);
      }
      expect(c['items'], [{'product_id': 'a', 'quantity': 3}]);
      throw http.ClientException('se cortó');
    });
    await tocar(t, 'Pagar productos');
    await tocar(t, 'Agregar');
    for (var i = 0; i < 4; i++) {
      await t.tap(find.byIcon(Icons.add), warnIfMissed: false); // no deja pasar de lo que hay
      await t.pump();
    }
    await tocar(t, 'Cobrar Bs 18,30');
    nfc.tarjeta = '04A1';
    await esperar(t);
    expect(find.textContaining('no se sabe si se cobró'), findsOneWidget);
    await cerrar(t);
  });

  testWidgets('con acceso limitado no se ofrecen los cobros', (t) async {
    await abrir(t, (p, c) => json(null), nivel: 1);
    expect(find.text('Escanear para acceso'), findsOneWidget);
    expect(find.text('Pagar productos'), findsNothing);
    await cerrar(t);
  });
}
