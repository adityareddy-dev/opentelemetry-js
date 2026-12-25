/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import { logs, metrics, trace } from '@opentelemetry/api';
import * as assert from 'assert';
import * as sinon from 'sinon';
import type {
  Instrumentation,
  InstrumentationConfig,
  InstrumentationModuleDefinition,
  InstrumentationScopeOptions,
  SpanCustomizationHook,
} from '../../src';
import { InstrumentationBase } from '../../src';

import { MeterProvider } from '@opentelemetry/sdk-metrics';
import { LoggerProvider } from '@opentelemetry/sdk-logs';

interface TestInstrumentationConfig extends InstrumentationConfig {
  isActive?: boolean;
}

class TestInstrumentation extends InstrumentationBase<TestInstrumentationConfig> {
  constructor(config = {}) {
    super('test', '1.0.0', config);
  }
  override enable() {}
  override disable() {}
  init() {}

  // the runInstrumentationEventHook, so we have to invoke it from the class for testing
  testRunHook(hookHandler?: SpanCustomizationHook<any>) {
    const span = this.tracer.startSpan('test');
    this._runSpanCustomizationHook(hookHandler, 'test', span, {});
  }
}

describe('BaseInstrumentation', function () {
  let instrumentation: Instrumentation;
  beforeEach(() => {
    instrumentation = new TestInstrumentation();
  });

  it('should create an instance', function () {
    assert.ok(instrumentation instanceof InstrumentationBase);
  });

  it('should have a name', function () {
    assert.deepStrictEqual(instrumentation.instrumentationName, 'test');
  });

  it('should have a version', function () {
    assert.deepStrictEqual(instrumentation.instrumentationVersion, '1.0.0');
  });

  describe('constructor', function () {
    it('should enable instrumentation by default', function () {
      let enableCalled = false;
      let updateMetricInstrumentsCalled = false;
      class TestInstrumentation2 extends TestInstrumentation {
        override enable() {
          enableCalled = true;
        }
        override _updateMetricInstruments() {
          updateMetricInstrumentsCalled = true;
        }
      }
      instrumentation = new TestInstrumentation2();
      assert.strictEqual(enableCalled, true);
      assert.strictEqual(updateMetricInstrumentsCalled, true);
    });
  });

  describe('scopeOptions', function () {
    const options = { schemaUrl: 'https://schemas.test/1.0.0' };
    const getTracer = sinon.stub();
    const getMeter = sinon.stub();
    const getLogger = sinon.stub();

    class ScopeOptionsInstrumentation extends InstrumentationBase {
      constructor(scopeOptions?: InstrumentationScopeOptions) {
        super('test', '1.0.0', {}, scopeOptions);
      }
      override enable() {}
      override disable() {}
      init() {}

      emit() {
        this.tracer.startSpan('test').end();
        this.logger.emit({ body: 'test' });
      }
    }

    function setGlobalProviders() {
      trace.setGlobalTracerProvider({ getTracer });
      metrics.setGlobalMeterProvider({ getMeter });
      logs.setGlobalLoggerProvider({ getLogger });
    }

    beforeEach(() => {
      getTracer.reset();
      getTracer.returns({ startSpan: () => ({ end() {} }) });
      getMeter.reset();
      getLogger.reset();
      getLogger.returns({ emit() {} });
    });

    afterEach(() => {
      trace.disable();
      metrics.disable();
      logs.disable();
    });

    it('should be passed to the global providers', function () {
      setGlobalProviders();
      new ScopeOptionsInstrumentation(options);

      for (const getter of [getTracer, getMeter, getLogger]) {
        sinon.assert.calledOnceWithExactly(getter, 'test', '1.0.0', options);
      }
    });

    it('should be passed to a global tracer and logger provider set later', function () {
      const instrumentation = new ScopeOptionsInstrumentation(options);
      setGlobalProviders();
      instrumentation.emit();

      for (const getter of [getTracer, getLogger]) {
        sinon.assert.calledOnceWithExactly(getter, 'test', '1.0.0', options);
      }
    });

    it('should be passed to the providers given to the setters', function () {
      const instrumentation = new ScopeOptionsInstrumentation(options);
      instrumentation.setTracerProvider({ getTracer });
      instrumentation.setMeterProvider({ getMeter });
      instrumentation.setLoggerProvider({ getLogger });

      for (const getter of [getTracer, getMeter, getLogger]) {
        sinon.assert.calledOnceWithExactly(getter, 'test', '1.0.0', options);
      }
    });

    it('should be undefined by default', function () {
      setGlobalProviders();
      const instrumentation = new ScopeOptionsInstrumentation();
      instrumentation.setTracerProvider({ getTracer });
      instrumentation.setMeterProvider({ getMeter });
      instrumentation.setLoggerProvider({ getLogger });

      for (const getter of [getTracer, getMeter, getLogger]) {
        sinon.assert.calledTwice(getter);
        assert.strictEqual(getter.firstCall.args[2], undefined);
        assert.strictEqual(getter.secondCall.args[2], undefined);
      }
    });
  });

  describe('setMeterProvider', function () {
    let otelTestingMeterProvider: MeterProvider;
    beforeEach(() => {
      otelTestingMeterProvider = new MeterProvider();
    });
    it('should call _updateMetricInstruments', function () {
      let called = true;
      class TestInstrumentation2 extends TestInstrumentation {
        override _updateMetricInstruments() {
          called = true;
        }
      }
      instrumentation = new TestInstrumentation2();
      instrumentation.setMeterProvider(otelTestingMeterProvider);
      assert.strictEqual(called, true);
    });
  });

  describe('setLoggerProvider', function () {
    it('should get a logger from provider', function () {
      let called = true;
      class TestLoggerProvider extends LoggerProvider {
        override getLogger(name: any, version?: any, options?: any) {
          called = true;
          return super.getLogger(name, version, options);
        }
      }
      instrumentation = new TestInstrumentation();
      if (instrumentation.setLoggerProvider) {
        instrumentation.setLoggerProvider(new TestLoggerProvider());
      }
      assert.strictEqual(called, true);
    });
  });

  describe('getConfig', function () {
    it('should return instrumentation config, "enabled" should be true by default', function () {
      const instrumentation: Instrumentation = new TestInstrumentation({
        isActive: false,
      });
      const configuration =
        instrumentation.getConfig() as TestInstrumentationConfig;
      assert.notStrictEqual(configuration, null);
      assert.strictEqual(configuration.isActive, false);
      assert.strictEqual(configuration.enabled, true);
    });
  });

  describe('setConfig', function () {
    it('should set a new config for instrumentation', function () {
      const instrumentation: Instrumentation = new TestInstrumentation();
      const config: TestInstrumentationConfig = {
        isActive: true,
      };
      instrumentation.setConfig(config);
      const configuration =
        instrumentation.getConfig() as TestInstrumentationConfig;
      assert.strictEqual(configuration.isActive, true);
    });

    it('should ensure "enabled" defaults to true', function () {
      const instrumentation: Instrumentation = new TestInstrumentation();
      const config: TestInstrumentationConfig = {
        isActive: true,
      };
      instrumentation.setConfig(config);
      const configuration =
        instrumentation.getConfig() as TestInstrumentationConfig;
      assert.strictEqual(configuration.enabled, true);
      assert.strictEqual(configuration.isActive, true);
    });
  });

  describe('getModuleDefinitions', function () {
    const moduleDefinition: InstrumentationModuleDefinition = {
      name: 'foo',
      patch: moduleExports => {},
      unpatch: moduleExports => {},
      moduleExports: {},
      files: [],
      supportedVersions: ['*'],
    };

    it('should return single module definition from init() as array ', function () {
      class TestInstrumentation2 extends TestInstrumentation {
        override init() {
          return moduleDefinition;
        }
      }
      const instrumentation = new TestInstrumentation2();

      assert.deepStrictEqual(instrumentation.getModuleDefinitions(), [
        moduleDefinition,
      ]);
    });

    it('should return multiple module definitions from init() as array ', function () {
      class TestInstrumentation2 extends TestInstrumentation {
        override init() {
          return [moduleDefinition, moduleDefinition, moduleDefinition];
        }
      }
      const instrumentation = new TestInstrumentation2();

      assert.deepStrictEqual(instrumentation.getModuleDefinitions(), [
        moduleDefinition,
        moduleDefinition,
        moduleDefinition,
      ]);
    });

    it('should return void from init() as empty array ', function () {
      class TestInstrumentation2 extends TestInstrumentation {
        override init() {
          return;
        }
      }
      const instrumentation = new TestInstrumentation2();

      assert.deepStrictEqual(instrumentation.getModuleDefinitions(), []);
    });

    describe('runInstrumentationEventHook', function () {
      it('should call the hook', function () {
        const instrumentation = new TestInstrumentation({});
        let called = false;
        const hook = () => {
          called = true;
        };
        instrumentation.testRunHook(hook);
        assert.strictEqual(called, true);
      });

      it('empty hook should work', function () {
        const instrumentation = new TestInstrumentation({});
        instrumentation.testRunHook(undefined);
      });

      it('exception in hook should not crash', function () {
        const instrumentation = new TestInstrumentation({});
        const hook = () => {
          throw new Error('test');
        };
        instrumentation.testRunHook(hook);
      });
    });
  });
});
