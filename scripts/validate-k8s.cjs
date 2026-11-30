const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const yaml = require(path.join(root, 'web/node_modules/js-yaml'));
const results = [];
for (const overlay of ['base', 'overlays/local', 'overlays/production']) {
  const rendered = execFileSync('kubectl', ['kustomize', `k8s/${overlay}`], {cwd: root, encoding: 'utf8'});
  const docs = yaml.loadAll(rendered).filter(Boolean);
  const find = (kind, name) => docs.find(d => d.kind === kind && d.metadata.name === name);
  assert(!docs.some(d => d.kind === 'Secret'), 'Never deploy example secrets');
  assert(!find('Deployment', 'postgres-deployment'), 'Use the same Supabase database as Auth');
  const names = new Set();
  for (const d of docs) {
    const key = `${d.kind}/${d.metadata.name}`; assert(!names.has(key), `Duplicate ${key}`); names.add(key);
    if (d.kind !== 'Namespace') assert.equal(d.metadata.namespace, 'swiftdrop');
    if (d.kind !== 'Deployment') continue;
    const pod=d.spec.template.spec;
    assert.equal(pod.automountServiceAccountToken, false);
    for (const v of pod.volumes || []) if (v.persistentVolumeClaim) assert(find('PersistentVolumeClaim',v.persistentVolumeClaim.claimName));
    for (const c of pod.containers) {
      assert(c.resources?.requests?.cpu && c.resources?.requests?.memory, `${key} resource requests`);
      assert(c.startupProbe && c.readinessProbe && c.livenessProbe, `${key} probes`);
      if (d.metadata.name.startsWith('swiftdrop-')) {
        assert(c.envFrom.some(e => e.secretRef?.name === 'swiftdrop-secrets'), `${key} missing secrets`);
        assert.equal(pod.securityContext.runAsNonRoot, true);
      }
    }
  }
  for(const d of docs.filter(d=>d.kind==='Service')) {
    const matching=docs.filter(p=>p.kind==='Deployment' && Object.entries(d.spec.selector).every(([k,v])=>p.spec.template.metadata.labels[k]===v));
    assert.equal(matching.length,1,`Service ${d.metadata.name} must select exactly one workload`);
  }
  const access=find('PersistentVolumeClaim','swiftdrop-uploads').spec.accessModes;
  assert.deepEqual(access,[overlay==='overlays/local'?'ReadWriteOnce':'ReadWriteMany']);
  const ingress=find('Ingress','swiftdrop-ingress');
  assert.equal(ingress.spec.ingressClassName,'nginx');
  assert.equal(ingress.spec.tls.length,overlay==='overlays/local'?0:1);
  results.push({overlay,resources:docs.length,passed:true});
}
fs.mkdirSync(path.join(root,'docs/test-reports'),{recursive:true});
fs.writeFileSync(path.join(root,'docs/test-reports/kubernetes-validation.json'),JSON.stringify({checkedAt:new Date().toISOString(),scope:'Offline rendering and resource contracts; not cluster admission or runtime',results},null,2)+'\n');
console.log(JSON.stringify(results,null,2));
