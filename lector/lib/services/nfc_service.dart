import 'package:flutter/services.dart';
import 'package:flutter_nfc_kit/flutter_nfc_kit.dart';

enum EstadoNfc { lista, apagada, noTiene }

/// Lee el número de una tarjeta. Solo se usa ese número: no se guarda nada en la tarjeta.
class NfcService {
  static NfcService yo = NfcService();

  Future<EstadoNfc> estado() async {
    try {
      return switch (await FlutterNfcKit.nfcAvailability) {
        NFCAvailability.available => EstadoNfc.lista,
        NFCAvailability.disabled => EstadoNfc.apagada,
        NFCAvailability.not_supported => EstadoNfc.noTiene,
      };
    } on PlatformException {
      return EstadoNfc.noTiene;
    }
  }

  /// Espera una tarjeta. Devuelve null si pasó el tiempo o si se canceló.
  Future<String?> leer() async {
    try {
      final tarjeta = await FlutterNfcKit.poll(timeout: const Duration(seconds: 20));
      await FlutterNfcKit.finish();
      return tarjeta.id.isEmpty ? null : tarjeta.id.toUpperCase();
    } on PlatformException {
      return null;
    }
  }

  Future<void> cancelar() async {
    try {
      await FlutterNfcKit.finish();
    } on PlatformException {
      // No había ninguna lectura en curso.
    }
  }
}
