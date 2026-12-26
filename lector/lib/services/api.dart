import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

class ErrorApi implements Exception {
  const ErrorApi(this.estado, this.mensaje);

  /// 0 cuando no hubo respuesta: el servidor pudo o no haber hecho lo que se le pidió.
  final int estado;
  final String mensaje;

  @override
  String toString() => mensaje;
}

/// La conexión con el servidor de EzTo. Guarda la dirección y la sesión, y la renueva sola.
class Api {
  Api({http.Client? cliente}) : _http = cliente ?? http.Client();

  static Api yo = Api();

  final http.Client _http;
  String servidor = '';
  String? _token;
  String? _refresh;
  Map<String, dynamic>? usuario;
  void Function()? alCerrar;
  Future<bool>? _renovando;

  bool get dentro => _refresh != null && usuario != null;
  int get nivel => usuario?['level'] as int? ?? 0;

  Future<void> cargar() async {
    final p = await SharedPreferences.getInstance();
    servidor = p.getString('servidor') ?? '';
    _refresh = p.getString('refresh');
    final guardado = p.getString('usuario');
    usuario = guardado == null ? null : jsonDecode(guardado) as Map<String, dynamic>;
  }

  Future<void> _guardar() async {
    final p = await SharedPreferences.getInstance();
    await p.setString('servidor', servidor);
    if (dentro) {
      await p.setString('refresh', _refresh!);
      await p.setString('usuario', jsonEncode(usuario));
    } else {
      await p.remove('refresh');
      await p.remove('usuario');
    }
  }

  /// Acepta «192.168.1.50:8080» y también la dirección completa copiada del navegador.
  static String limpiarDireccion(String texto) {
    var t = texto.trim();
    if (!t.contains('://')) t = 'http://$t';
    final u = Uri.tryParse(t);
    if (u == null || u.host.isEmpty) throw const ErrorApi(422, 'Escribe la dirección del servidor.');
    return '${u.scheme}://${u.host}${u.hasPort ? ':${u.port}' : ''}';
  }

  Future<void> entrar(String direccion, String correo, String clave) async {
    servidor = limpiarDireccion(direccion);
    final s = await _enviar('POST', '/auth/login', {'email': correo.trim(), 'password': clave}) as Map<String, dynamic>;
    final quien = s['user'] as Map<String, dynamic>;
    if (quien['role'] == 'gym_member') {
      throw const ErrorApi(403, 'Entra con una cuenta del personal del gimnasio.');
    }
    _token = s['token'] as String;
    _refresh = s['refresh'] as String;
    usuario = quien;
    await _guardar();
  }

  Future<void> salir() async {
    final codigo = _refresh;
    _token = _refresh = usuario = null;
    await _guardar();
    alCerrar?.call();
    if (codigo != null) {
      await _enviar('POST', '/auth/logout', {'refresh': codigo}).catchError((_) => null);
    }
  }

  Future<bool> _renovar() async {
    try {
      final s = await _enviar('POST', '/auth/refresh', {'refresh': _refresh}) as Map<String, dynamic>;
      _token = s['token'] as String;
      usuario = s['user'] as Map<String, dynamic>? ?? usuario;
      await _guardar();
      return true;
    } on ErrorApi catch (e) {
      if (e.estado == 401) await salir();
      return false;
    }
  }

  Future<dynamic> pedir(String metodo, String ruta, [Object? cuerpo]) async {
    try {
      return await _enviar(metodo, ruta, cuerpo);
    } on ErrorApi catch (e) {
      if (e.estado != 401 || !dentro) rethrow;
      final listo = await (_renovando ??= _renovar().whenComplete(() => _renovando = null));
      if (!listo) rethrow;
      return _enviar(metodo, ruta, cuerpo);
    }
  }

  Future<dynamic> _enviar(String metodo, String ruta, [Object? cuerpo]) async {
    final pedido = http.Request(metodo, Uri.parse('$servidor/api$ruta'))
      ..headers['content-type'] = 'application/json';
    if (_token != null) pedido.headers['authorization'] = 'Bearer $_token';
    if (cuerpo != null) pedido.body = jsonEncode(cuerpo);
    final http.Response r;
    try {
      r = await http.Response.fromStream(await _http.send(pedido).timeout(const Duration(seconds: 12)));
    } catch (_) {
      throw const ErrorApi(0, 'No hay conexión con el servidor.');
    }
    dynamic datos;
    try {
      datos = r.bodyBytes.isEmpty ? null : jsonDecode(utf8.decode(r.bodyBytes));
    } on FormatException {
      throw ErrorApi(r.statusCode < 400 ? 502 : r.statusCode, 'En esa dirección no responde EzTo.');
    }
    if (r.statusCode >= 400) {
      throw ErrorApi(r.statusCode, (datos is Map ? datos['detail'] : null) as String? ?? 'El servidor no responde.');
    }
    return datos;
  }
}

String bs(num monto) {
  final partes = monto.toStringAsFixed(2).split('.');
  final enteros = partes[0].replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+$)'), (m) => '${m[1]}.');
  return 'Bs $enteros,${partes[1]}';
}
