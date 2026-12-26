import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../services/api.dart';
import '../services/nfc_service.dart';
import 'piezas.dart';

/// La pantalla de la puerta: muestra el resultado unos segundos y queda lista para la siguiente tarjeta.
class AccessNfcScreen extends StatefulWidget {
  const AccessNfcScreen({super.key});

  @override
  State<AccessNfcScreen> createState() => _AccessNfcScreenState();
}

class _AccessNfcScreenState extends State<AccessNfcScreen> {
  static const _motivos = {
    'unknown_card': 'Tarjeta desconocida',
    'suspended': 'Miembro suspendido',
    'no_membership': 'Sin membresía',
    'expired': 'Membresía vencida',
  };

  EstadoNfc? _estado;
  bool _leyendo = true;
  Map<String, dynamic>? _paso;
  String? _error;
  Timer? _limpiar;

  @override
  void initState() {
    super.initState();
    _escuchar();
  }

  @override
  void dispose() {
    _leyendo = false;
    _limpiar?.cancel();
    NfcService.yo.cancelar();
    super.dispose();
  }

  Future<void> _escuchar() async {
    _leyendo = true;
    final estado = await NfcService.yo.estado();
    if (!mounted) return;
    setState(() => _estado = estado);
    if (estado != EstadoNfc.lista) return;
    while (mounted && _leyendo) {
      final id = await NfcService.yo.leer();
      if (id != null && mounted) await _registrar(id);
      await Future<void>.delayed(const Duration(milliseconds: 300));
    }
  }

  Future<void> _aMano() async {
    _leyendo = false;
    await NfcService.yo.cancelar();
    if (!mounted) return;
    final id = await pedirTarjeta(context, 'Acerca la tarjeta para registrar el paso');
    if (id != null) await _registrar(id);
    if (mounted) unawaited(_escuchar());
  }

  Future<void> _registrar(String id) async {
    Map<String, dynamic>? paso;
    String? error;
    try {
      paso = await Api.yo.pedir('POST', '/nfc/access', {'nfc_id': id}) as Map<String, dynamic>;
    } on ErrorApi catch (e) {
      error = e.mensaje;
    }
    if (!mounted) return;
    setState(() {
      _paso = paso;
      _error = error;
    });
    _limpiar?.cancel();
    _limpiar = Timer(const Duration(seconds: 6), () => mounted ? setState(() => _paso = _error = null) : null);
  }

  @override
  Widget build(BuildContext context) {
    final paso = _paso;
    final pasa = paso?['access_granted'] == true;
    final hayResultado = paso != null || _error != null;
    return Scaffold(
      appBar: AppBar(title: const Text('Verificación de acceso')),
      backgroundColor: !hayResultado ? null : (pasa ? const Color(0xFF064E3B) : const Color(0xFF7F1D1D)),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Semantics(
              liveRegion: true,
              child: Column(
                children: hayResultado
                    ? [
                        Icon(pasa ? (paso!['kind'] == 'exit' ? Icons.logout : Icons.check_circle) : Icons.cancel, size: 120, color: Colors.white),
                        const SizedBox(height: 24),
                        Text(_titulo(paso, pasa), textAlign: TextAlign.center, style: const TextStyle(fontSize: 30, fontWeight: FontWeight.bold, color: Colors.white)),
                        const SizedBox(height: 12),
                        Text(_detalle(paso, pasa), textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, color: Colors.white)),
                      ]
                    : [
                        const Icon(Icons.nfc, size: 80, color: Colors.tealAccent),
                        const SizedBox(height: 20),
                        Text(
                          switch (_estado) {
                            EstadoNfc.noTiene => 'Este teléfono no tiene NFC',
                            EstadoNfc.apagada => 'El NFC de este teléfono está apagado',
                            _ => 'Acerca tu tarjeta para entrar o salir',
                          },
                          textAlign: TextAlign.center,
                          style: const TextStyle(fontSize: 18, color: Colors.white),
                        ),
                        const SizedBox(height: 24),
                        if (_estado == EstadoNfc.lista) const CircularProgressIndicator(color: Colors.tealAccent),
                        if (_estado == EstadoNfc.apagada) ElevatedButton(onPressed: _escuchar, child: const Text('Reintentar')),
                        const SizedBox(height: 24),
                        TextButton(onPressed: _aMano, child: const Text('Escribir el número')),
                      ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  String _titulo(Map<String, dynamic>? paso, bool pasa) {
    if (paso == null) return 'No se pudo registrar';
    if (pasa) return paso['kind'] == 'exit' ? 'Hasta pronto, ${paso['name']}' : 'Adelante, ${paso['name']}';
    return paso['reason'] == 'unknown_card' ? _motivos['unknown_card']! : '${paso['name']}';
  }

  String _detalle(Map<String, dynamic>? paso, bool pasa) {
    if (paso == null) return _error!;
    if (paso['repeated'] == true) return 'Ya se había registrado hace un momento';
    if (!pasa) return paso['reason'] == 'unknown_card' ? 'Pide en recepción que la vinculen' : _motivos[paso['reason']] ?? '';
    if (paso['kind'] == 'exit') return 'Estuviste ${paso['minutes']} min';
    final hasta = '${paso['end_date']}'.split('-').reversed.join('/');
    return '${paso['plan']}, hasta el $hasta';
  }
}
